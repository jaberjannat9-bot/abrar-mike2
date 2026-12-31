import { EQ_FREQUENCIES } from './constants';
import type { AmbientMixerState, EqSettings, SoundTestType, StudioEffectMode } from '../types';

function createReverbImpulse(ctx: AudioContext, durationSec = 2.4, decay = 2.6): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const impulse = ctx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const channelData = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const envelope = Math.pow(1 - i / length, decay);
      channelData[i] = (Math.random() * 2 - 1) * envelope;
    }
  }
  return impulse;
}

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private connectedElement: HTMLAudioElement | null = null;
  private preampNode: GainNode | null = null;
  private eqNodes: BiquadFilterNode[] = [];
  private bassBoostNode: BiquadFilterNode | null = null;
  private pannerNode: StereoPannerNode | null = null;
  private orbitPannerNode: StereoPannerNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbDryGain: GainNode | null = null;
  private reverbWetGain: GainNode | null = null;
  private spatialSplitter: ChannelSplitterNode | null = null;
  private spatialMerger: ChannelMergerNode | null = null;
  private spatialDelayL: DelayNode | null = null;
  private spatialDelayR: DelayNode | null = null;
  private spatialDryGain: GainNode | null = null;
  private spatialWetGain: GainNode | null = null;
  private masterGainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;

  private orbitInterval: number | null = null;
  private orbitPhase = 0;
  private currentBalance = 0;

  // Locator chime
  private chimeInterval: number | null = null;
  private chimeAudioCtx: AudioContext | null = null;

  // Sound check diagnostic tone
  private testAudioCtx: AudioContext | null = null;
  private testStopTimer: number | null = null;

  // Ambient focus noise synthesizer
  private ambientCtx: AudioContext | null = null;
  private ambientRainGain: GainNode | null = null;
  private ambientWindGain: GainNode | null = null;
  private ambientBrownGain: GainNode | null = null;
  private ambientWindLfo: OscillatorNode | null = null;
  private ambientSources: AudioBufferSourceNode[] = [];

  public connect(audioElement: HTMLAudioElement, settings: EqSettings, spatialEnabled: boolean) {
    if (this.connectedElement === audioElement && this.ctx) {
      this.applySettings(settings, spatialEnabled);
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }

    if (this.connectedElement !== audioElement) {
      this.sourceNode = this.ctx.createMediaElementSource(audioElement);
      this.connectedElement = audioElement;
    }

    this.preampNode = this.ctx.createGain();
    this.eqNodes = EQ_FREQUENCIES.map((freq, index) => {
      const filter = this.ctx!.createBiquadFilter();
      if (index === 0) {
        filter.type = 'lowshelf';
      } else if (index === EQ_FREQUENCIES.length - 1) {
        filter.type = 'highshelf';
      } else {
        filter.type = 'peaking';
        filter.Q.value = 1.4;
      }
      filter.frequency.value = freq;
      filter.gain.value = 0;
      return filter;
    });

    this.bassBoostNode = this.ctx.createBiquadFilter();
    this.bassBoostNode.type = 'lowshelf';
    this.bassBoostNode.frequency.value = 85;
    this.bassBoostNode.gain.value = 0;

    this.pannerNode = this.ctx.createStereoPanner();
    this.orbitPannerNode = this.ctx.createStereoPanner();

    // Procedural Studio Reverb (lightweight 1.3s impulse to avoid mobile CPU stutter)
    this.reverbNode = this.ctx.createConvolver();
    this.reverbNode.buffer = createReverbImpulse(this.ctx, 1.3, 2.8);
    this.reverbDryGain = this.ctx.createGain();
    this.reverbWetGain = this.ctx.createGain();

    // Spatial Stereo Widener
    this.spatialDryGain = this.ctx.createGain();
    this.spatialWetGain = this.ctx.createGain();
    this.spatialSplitter = this.ctx.createChannelSplitter(2);
    this.spatialMerger = this.ctx.createChannelMerger(2);
    this.spatialDelayL = this.ctx.createDelay(0.05);
    this.spatialDelayR = this.ctx.createDelay(0.05);
    this.spatialDelayL.delayTime.value = 0.011;
    this.spatialDelayR.delayTime.value = 0.016;

    this.analyserNode = this.ctx.createAnalyser();
    this.analyserNode.fftSize = 256;
    this.analyserNode.smoothingTimeConstant = 0.8;

    this.masterGainNode = this.ctx.createGain();
    this.masterGainNode.gain.value = 1;

    if (!this.sourceNode) return;
    this.sourceNode.connect(this.preampNode);
    let lastNode: AudioNode = this.preampNode;
    for (const filter of this.eqNodes) {
      lastNode.connect(filter);
      lastNode = filter;
    }
    lastNode.connect(this.bassBoostNode);
    this.bassBoostNode.connect(this.pannerNode);
    this.pannerNode.connect(this.orbitPannerNode);

    // Reverb split
    this.orbitPannerNode.connect(this.reverbDryGain);
    this.orbitPannerNode.connect(this.reverbNode);
    this.reverbNode.connect(this.reverbWetGain);

    // Spatial widener bus
    const postReverb = this.ctx.createGain();
    this.reverbDryGain.connect(postReverb);
    this.reverbWetGain.connect(postReverb);

    postReverb.connect(this.spatialDryGain);
    this.spatialDryGain.connect(this.analyserNode);

    postReverb.connect(this.spatialSplitter);
    this.spatialSplitter.connect(this.spatialDelayL, 1);
    this.spatialSplitter.connect(this.spatialDelayR, 0);
    this.spatialDelayL.connect(this.spatialMerger, 0, 0);
    this.spatialDelayR.connect(this.spatialMerger, 0, 1);
    this.spatialMerger.connect(this.spatialWetGain);
    this.spatialWetGain.connect(this.analyserNode);

    this.analyserNode.connect(this.masterGainNode);
    this.masterGainNode.connect(this.ctx.destination);

    this.applySettings(settings, spatialEnabled);
  }

  public async resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      try {
        await this.ctx.resume();
      } catch {
        // Ignore resume errors before user gesture
      }
    }
  }

  private setOrbitMode(active: boolean) {
    if (active) {
      if (this.orbitInterval !== null) return;
      this.orbitInterval = window.setInterval(() => {
        if (!this.orbitPannerNode || !this.ctx || document.hidden) return;
        this.orbitPhase += 0.055;
        const pan = Math.sin(this.orbitPhase) * 0.85;
        this.orbitPannerNode.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.08);
      }, 90);
    } else {
      if (this.orbitInterval !== null) {
        window.clearInterval(this.orbitInterval);
        this.orbitInterval = null;
      }
      if (this.orbitPannerNode && this.ctx) {
        this.orbitPannerNode.pan.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
    }
  }

  public applySettings(settings: EqSettings, spatialEnabled: boolean) {
    if (!this.ctx || !this.preampNode || !this.bassBoostNode || !this.pannerNode) return;
    const now = this.ctx.currentTime;

    const active = settings.enabled;
    const preampDb = active ? settings.preamp : 0;
    const linearPreamp = Math.pow(10, preampDb / 20);
    this.preampNode.gain.setTargetAtTime(linearPreamp, now, 0.02);

    this.eqNodes.forEach((filter, idx) => {
      const targetGain = active ? (settings.gains[idx] ?? 0) : 0;
      filter.gain.setTargetAtTime(targetGain, now, 0.025);
    });

    this.bassBoostNode.gain.setTargetAtTime(active ? settings.bassBoost : 0, now, 0.03);
    this.currentBalance = Math.max(-1, Math.min(1, settings.balance));
    this.pannerNode.pan.setTargetAtTime(this.currentBalance, now, 0.02);

    // Effect mode (8D Orbit / Slowed+Reverb / Nightcore)
    const effect: StudioEffectMode = settings.effectMode || 'normal';
    this.setOrbitMode(effect === '8d');

    const reverbPct =
      effect === 'slowed_reverb'
        ? Math.max(0.45, (settings.reverbLevel || 0) / 100)
        : effect === '8d'
        ? Math.max(0.24, (settings.reverbLevel || 0) / 100)
        : (settings.reverbLevel || 0) / 100;

    if (this.reverbDryGain && this.reverbWetGain) {
      if (reverbPct <= 0.01) {
        this.reverbDryGain.gain.setTargetAtTime(1, now, 0.04);
        this.reverbWetGain.gain.setTargetAtTime(0, now, 0.04);
      } else {
        this.reverbDryGain.gain.setTargetAtTime(1 - reverbPct * 0.35, now, 0.05);
        this.reverbWetGain.gain.setTargetAtTime(reverbPct * 0.55, now, 0.05);
      }
    }

    const widthFactor = spatialEnabled
      ? Math.max(0.3, settings.spatialWidth / 100)
      : effect === '8d'
      ? Math.max(0.4, settings.spatialWidth / 100)
      : settings.spatialWidth / 100;
    const clampedWidth = Math.max(0, Math.min(1, widthFactor));

    if (this.spatialDryGain && this.spatialWetGain) {
      this.spatialDryGain.gain.setTargetAtTime(1 - clampedWidth * 0.25, now, 0.04);
      this.spatialWetGain.gain.setTargetAtTime(clampedWidth * 0.36, now, 0.04);
    }
  }

  public setVolume(volume: number) {
    if (this.masterGainNode && this.ctx) {
      this.masterGainNode.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), this.ctx.currentTime, 0.02);
    }
  }

  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyserNode) return false;
    this.analyserNode.getByteFrequencyData(target);
    return true;
  }

  public startFindChime(channel: 'left' | 'right' | 'both') {
    this.stopFindChime();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.chimeAudioCtx = new AudioCtx();
    const panValue = channel === 'left' ? -1 : channel === 'right' ? 1 : 0;

    const triggerPulse = () => {
      if (!this.chimeAudioCtx) return;
      const now = this.chimeAudioCtx.currentTime;
      const osc = this.chimeAudioCtx.createOscillator();
      const gain = this.chimeAudioCtx.createGain();
      const panner = this.chimeAudioCtx.createStereoPanner();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1850, now);
      osc.frequency.exponentialRampToValueAtTime(2650, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(1850, now + 0.28);
      panner.pan.value = panValue;

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(0.32, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);

      osc.connect(gain);
      gain.connect(panner);
      panner.connect(this.chimeAudioCtx.destination);
      osc.start(now);
      osc.stop(now + 0.35);
    };

    triggerPulse();
    this.chimeInterval = window.setInterval(triggerPulse, 550);
  }

  public stopFindChime() {
    if (this.chimeInterval !== null) {
      window.clearInterval(this.chimeInterval);
      this.chimeInterval = null;
    }
    if (this.chimeAudioCtx) {
      this.chimeAudioCtx.close().catch(() => undefined);
      this.chimeAudioCtx = null;
    }
  }

  // Real Earphone & Stereo Diagnostic Test
  public playSoundTest(type: SoundTestType, onDone?: () => void) {
    this.stopSoundTest();
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      onDone?.();
      return;
    }

    const ctx = new AudioCtx();
    this.testAudioCtx = ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const panner = ctx.createStereoPanner();

    let durationSec = 1.4;
    if (type === 'left' || type === 'right' || type === 'center') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.setValueAtTime(554.37, now + 0.35);
      osc.frequency.setValueAtTime(659.25, now + 0.7);
      panner.pan.value = type === 'left' ? -1 : type === 'right' ? 1 : 0;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.06);
      gain.gain.setValueAtTime(0.22, now + 1.15);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
    } else if (type === 'bass') {
      durationSec = 2.6;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(36, now);
      osc.frequency.exponentialRampToValueAtTime(115, now + 2.4);
      panner.pan.value = 0;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.15);
      gain.gain.setValueAtTime(0.3, now + 2.2);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.6);
    } else {
      durationSec = 2.0;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(8000, now);
      osc.frequency.exponentialRampToValueAtTime(12500, now + 1.8);
      panner.pan.value = 0;
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.12);
      gain.gain.setValueAtTime(0.1, now + 1.7);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 2.0);
    }

    osc.connect(gain);
    gain.connect(panner);
    panner.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.05);

    this.testStopTimer = window.setTimeout(() => {
      this.stopSoundTest();
      onDone?.();
    }, (durationSec + 0.1) * 1000);
  }

  public stopSoundTest() {
    if (this.testStopTimer !== null) {
      window.clearTimeout(this.testStopTimer);
      this.testStopTimer = null;
    }
    if (this.testAudioCtx) {
      this.testAudioCtx.close().catch(() => undefined);
      this.testAudioCtx = null;
    }
  }

  // Real-time synthesized Ambient Focus Mixer (zero audio files, 100% free & offline)
  private ensureAmbientEngine() {
    if (this.ambientCtx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ambientCtx = ctx;

    const bufferSize = ctx.sampleRate * 4;
    const createNoiseBuffer = (type: 'white' | 'pink' | 'brown') => {
      const buf = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const out = buf.getChannelData(ch);
        if (type === 'white') {
          for (let i = 0; i < bufferSize; i++) out[i] = Math.random() * 2 - 1;
        } else if (type === 'pink') {
          let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
          for (let i = 0; i < bufferSize; i++) {
            const w = Math.random() * 2 - 1;
            b0 = 0.99886 * b0 + w * 0.0555179;
            b1 = 0.99332 * b1 + w * 0.0750759;
            b2 = 0.96900 * b2 + w * 0.1538520;
            b3 = 0.86650 * b3 + w * 0.3104856;
            b4 = 0.55000 * b4 + w * 0.5329522;
            b5 = -0.7616 * b5 - w * 0.0168980;
            out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.04;
            b6 = w * 0.115926;
          }
        } else {
          let last = 0;
          for (let i = 0; i < bufferSize; i++) {
            const w = Math.random() * 2 - 1;
            out[i] = (last + 0.02 * w) / 1.02;
            last = out[i];
            out[i] *= 0.8;
          }
        }
      }
      return buf;
    };

    // Rain (filtered pink noise)
    const rainSrc = ctx.createBufferSource();
    rainSrc.buffer = createNoiseBuffer('pink');
    rainSrc.loop = true;
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.value = 1800;
    rainFilter.Q.value = 0.45;
    this.ambientRainGain = ctx.createGain();
    this.ambientRainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.ambientRainGain);
    this.ambientRainGain.connect(ctx.destination);
    rainSrc.start();

    // Wind (LFO-modulated lowpass white noise)
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = createNoiseBuffer('white');
    windSrc.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 340;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.14;
    lfoGain.gain.value = 170;
    lfo.connect(lfoGain);
    lfoGain.connect(windFilter.frequency);
    lfo.start();
    this.ambientWindLfo = lfo;
    this.ambientWindGain = ctx.createGain();
    this.ambientWindGain.gain.value = 0;
    windSrc.connect(windFilter);
    windFilter.connect(this.ambientWindGain);
    this.ambientWindGain.connect(ctx.destination);
    windSrc.start();

    // Deep Brown Noise
    const brownSrc = ctx.createBufferSource();
    brownSrc.buffer = createNoiseBuffer('brown');
    brownSrc.loop = true;
    const brownFilter = ctx.createBiquadFilter();
    brownFilter.type = 'lowpass';
    brownFilter.frequency.value = 260;
    this.ambientBrownGain = ctx.createGain();
    this.ambientBrownGain.gain.value = 0;
    brownSrc.connect(brownFilter);
    brownFilter.connect(this.ambientBrownGain);
    this.ambientBrownGain.connect(ctx.destination);
    brownSrc.start();

    this.ambientSources = [rainSrc, windSrc, brownSrc];
  }

  public setAmbientMixer(state: AmbientMixerState) {
    const anyActive = state.rain > 0 || state.wind > 0 || state.brown > 0;
    if (!anyActive && !this.ambientCtx) return;

    if (anyActive) {
      this.ensureAmbientEngine();
    }
    if (!this.ambientCtx) return;

    if (anyActive && this.ambientCtx.state === 'suspended') {
      this.ambientCtx.resume().catch(() => undefined);
    }

    const now = this.ambientCtx.currentTime;
    this.ambientRainGain?.gain.setTargetAtTime(state.rain * 0.55, now, 0.12);
    this.ambientWindGain?.gain.setTargetAtTime(state.wind * 0.16, now, 0.15);
    this.ambientBrownGain?.gain.setTargetAtTime(state.brown * 0.42, now, 0.12);
  }

  public dispose() {
    this.setOrbitMode(false);
    this.stopFindChime();
    this.stopSoundTest();
    this.ambientSources.forEach((s) => {
      try {
        s.stop();
      } catch {
        // Ignore
      }
    });
    this.ambientSources = [];
    try {
      this.ambientWindLfo?.stop();
    } catch {
      // Ignore
    }
    if (this.ambientCtx) {
      this.ambientCtx.close().catch(() => undefined);
      this.ambientCtx = null;
    }
  }
}

export const audioEngine = new StudioAudioEngine();

export async function setAudioSinkDevice(
  audioElement: HTMLAudioElement | null,
  sinkId: string
): Promise<boolean> {
  if (!audioElement) return false;
  const el = audioElement as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
  if (typeof el.setSinkId !== 'function') return false;
  try {
    await el.setSinkId(sinkId);
    return true;
  } catch {
    return false;
  }
}
