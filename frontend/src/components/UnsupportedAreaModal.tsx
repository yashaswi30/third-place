import { DEFAULT_POPULAR_LOCALITIES } from "@/lib/localitySearch";

type UnsupportedAreaModalProps = {
  open: boolean;
  areaName: string;
  onClose: () => void;
  onPopularAreaClick: (area: string) => void;
  onRegisterInterest: () => void;
  popularAreas?: readonly string[];
};

const UnsupportedAreaModal = ({
  open,
  areaName,
  onClose,
  onPopularAreaClick,
  onRegisterInterest,
  popularAreas = DEFAULT_POPULAR_LOCALITIES,
}: UnsupportedAreaModalProps) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 px-4">
      <div className="relative w-full max-w-lg rounded-3xl border border-white/10 bg-[#12382d] p-6 text-white shadow-2xl">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 text-white/60 hover:text-white"
          aria-label="Close"
        >
          ✕
        </button>

        <h3 className="text-2xl font-semibold text-white">
          We&apos;re still mapping this area 👀
        </h3>

        <p className="mt-2 text-sm text-white/70">
          We couldn&apos;t find data for{" "}
          <span className="font-semibold text-white">{areaName}</span> yet, but
          you can still explore nearby areas.
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {popularAreas.map((place) => (
            <button
              key={place}
              type="button"
              onClick={() => onPopularAreaClick(place)}
              className="rounded-full border border-white/30 px-4 py-1 text-white/80 backdrop-blur-sm transition hover:bg-white/20 hover:text-white"
            >
              {place}
            </button>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onRegisterInterest}
            className="mt-6 rounded-xl bg-[#f6b332] px-5 py-3 font-medium text-[#0b3d2e] transition hover:bg-[#ffd166]"
          >
            Register interest in this area
          </button>
        </div>
      </div>
    </div>
  );
};

export default UnsupportedAreaModal;
