import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('AirTune ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#101215] text-[#F3F4F6] flex items-center justify-center p-6">
          <div className="max-w-sm w-full rounded-3xl bg-[#171A1F] border border-[#323742] p-6 text-center space-y-4">
            <img
              src="/assets/aistudio/file_0000000038d09208931b78b4be0ba417_14715553.png"
              alt="AirTune লোগো"
              className="w-14 h-14 rounded-2xl object-cover bg-[#101215] mx-auto"
            />
            <h1 className="font-display text-xl font-bold">AirTune রিলোড প্রয়োজন</h1>
            <p className="text-sm text-[#A6ACB8]">
              একটি সাময়িক সমস্যা দেখা দিয়েছে। নিচের বাটনে ট্যাপ করে আবার চালু করুন।
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-6 rounded-xl bg-[#E8923E] text-[#101215] text-sm font-semibold"
            >
              আবার চালু করুন
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
