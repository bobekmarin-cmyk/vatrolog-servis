"use client";

type Props = {
  title: string;
  message?: string;
};

export default function LoadingOverlay({ title, message }: Props) {
  return (
    <div className="fixed inset-0 z-[9998] flex items-center justify-center bg-black/35 p-4 backdrop-blur-[1px]">
      <div className="rounded-md bg-white px-5 py-4 text-center ring-1 ring-black/10">
        <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-4 border-[#dadadd] border-t-red-600" />
        <div className="text-sm font-semibold text-[#1d1d1f]">{title}</div>
        {message ? <div className="mt-1 text-xs text-[#55565c]">{message}</div> : null}
      </div>
    </div>
  );
}
