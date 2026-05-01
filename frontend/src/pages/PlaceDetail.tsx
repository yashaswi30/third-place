import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { moodTagsOptions, placeDetailOptions } from "@/queries/places";
import Navbar from "@/components/Navbar";


type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

const dayLabels: DayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const weekdayLabels: Record<DayKey, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};

const moodEmojiMap: Record<string, string> = {
  cosy: "🧸",
  creative: "🎨",
  lively: "⚡",
  outdoorsy: "🌿",
  quiet: "🤫",
  relaxed: "😌",
  social: "🫶",
  studious: "📚",
};

const getMoodEmoji = (tagName: string) =>
  moodEmojiMap[tagName.toLowerCase()] ?? "🙂";

const getTodayKey = (): DayKey => {
  const day = new Date().getDay();
  const mapping: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  return mapping[day];
};

const formatStatus = (status: string | null) => {
  if (!status) return "Unknown";
  return status.replaceAll("_", " ");
};

export default function PlaceDetail() {
  const navigate = useNavigate();
  const { placeId } = useParams<{ placeId: string }>();

  const { data: place, isLoading, isError } = useQuery(
    placeDetailOptions(placeId ?? ""),
  );

  const todayKey = useMemo(() => getTodayKey(), []);


  const queryClient = useQueryClient();

const [selectedMoodToSubmit, setSelectedMoodToSubmit] = useState("");
const [isSubmittingMood, setIsSubmittingMood] = useState(false);
const [moodSubmitMessage, setMoodSubmitMessage] = useState("");
const [isMoodPickerOpen, setIsMoodPickerOpen] = useState(false);
const { data: moodOptions = [] } = useQuery(moodTagsOptions());
const [hasVisitedPlace, setHasVisitedPlace] = useState(false);

const handleAddMoodTag = async () => {
  if (!place?.place_id) return;

  if (!selectedMoodToSubmit) {
    setMoodSubmitMessage("Please choose a mood tag first.");
    return;
  }

  setMoodSubmitMessage("");
  setIsSubmittingMood(true);

  try {
    const position = await new Promise<GeolocationPosition>((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 10000,
      });
    });

    const response = await fetch(
      `${import.meta.env.VITE_API_URL ?? "http://localhost:8000"}/api/places/${encodeURIComponent(place.place_id)}/mood-tags`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tag_name: selectedMoodToSubmit,
          user_lat: position.coords.latitude,
          user_lng: position.coords.longitude,
        }),
      },
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data?.message || "Failed to submit mood tag.");
    }

    setMoodSubmitMessage("Mood tag added successfully.");
    setSelectedMoodToSubmit("");

    await queryClient.invalidateQueries({
      queryKey: ["places", "detail", place.place_id],
    });

    await queryClient.invalidateQueries({
      queryKey: ["places"],
    });
  } catch (error) {
    if (error instanceof GeolocationPositionError) {
      setMoodSubmitMessage("Location access is required to add a mood tag.");
    } else if (error instanceof Error) {
      setMoodSubmitMessage(error.message);
    } else {
      setMoodSubmitMessage("Failed to submit mood tag.");
    }
  } finally {
    setIsSubmittingMood(false);
  }
};

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#f5f2ea] text-[#24463b]">
        <Navbar />
        <main className="mx-auto max-w-7xl px-6 py-10">
          <p className="text-lg font-semibold">Loading place details...</p>
        </main>
      </div>
    );
  }

  if (isError || !place) {
    return (
      <div className="min-h-screen bg-[#f5f2ea] text-[#24463b]">
        <Navbar  />
        <main className="mx-auto max-w-7xl px-6 py-10">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="mb-6 inline-flex items-center rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#24463b] shadow-sm ring-1 ring-[#e4dccb]"
          >
            ← Back
          </button>
          <p className="text-lg font-semibold">Could not load place details.</p>
        </main>
      </div>
    );
  }

  const photoUrl =
    place.place_first_photo_ref && place.place_first_photo_ref.startsWith("http")
      ? place.place_first_photo_ref
      : "/placeholder-place.jpg";

  return (
    <div className="p-23 bg-[#f5f2ea]">
      <div className="mb-3">
  <button
    type="button"
    onClick={() => navigate(-1)}
    className="inline-flex items-center gap-2 rounded-full border border-[#ddd5c7] bg-white px-4 py-2 text-sm font-semibold text-[#24463b] shadow-sm transition hover:bg-[#f8f5ee]"
  >
    <span className="text-base">←</span>
    <span>Back</span>
  </button>
</div>
 <section className="grid gap-5 lg:grid-cols-12 ">
  <Navbar />
  {/* Main feature card */}
  <div className="rounded-[2rem] bg-white p-5 shadow-sm ring-1 ring-[#e7decd] lg:col-span-8">
    <div className="flex flex-col gap-5 md:flex-row">
      <div className="w-full md:w-[240px] shrink-0">
        <img
          src={photoUrl}
          alt={place.place_name ?? "Place"}
          className="h-[220px] w-full rounded-[1.5rem] object-cover"
        />
      </div>

      <div className="flex flex-1 flex-col">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          {place.category_name && (
            <span className="rounded-full bg-[#dcebdc] px-3 py-1 text-xs font-semibold text-[#2c5a46]">
              {place.category_name}
            </span>
          )}

          {place.theme_name && (
            <span className="rounded-full bg-[#f1eee5] px-3 py-1 text-xs font-semibold text-[#6c756f]">
              {place.theme_name}
            </span>
          )}

          {(place.place_rating || place.place_total_reviews) && (
            <span className="ml-auto text-sm font-semibold text-[#4b5b54]">
              ⭐ {place.place_rating ?? "—"}{" "}
              <span className="text-[#7e877f]">
                ({place.place_total_reviews ?? "0"})
              </span>
            </span>
          )}
        </div>

        <h1 className="text-3xl font-bold text-[#24463b]">
          {place.place_name ?? "Unnamed place"}
        </h1>

        <p className="mt-3 max-w-2xl text-[15px] leading-7 text-[#55635d]">
          {place.place_description ||
            "No description available for this place yet."}
        </p>

        <div className="mt-6 flex flex-wrap gap-3">
          {place.place_google_maps_url && (
            <a
              href={place.place_google_maps_url}
              target="_blank"
              rel="noreferrer"
              className="rounded-full bg-[#0e5a43] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0a4634]"
            >
              Get Directions
            </a>
          )}

          {place.place_website && (
            <a
              href={place.place_website}
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-[#d6d0c1] bg-white px-5 py-3 text-sm font-semibold text-[#24463b] transition hover:bg-[#faf7f0]"
            >
              Visit Website
            </a>
          )}
        </div>
      </div>
    </div>
  </div>

  {/* Right top cards */}
  <div className="space-y-5 lg:col-span-4">
    {/* Operational status */}
    <div className="rounded-[2rem] bg-[#d7ecc9] p-6 shadow-sm ring-1 ring-[#d4e4c9]">
   

  <div className="mb-6 flex items-start justify-between gap-4">
  <div className="flex items-center gap-2">
    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white/70 text-lg shadow-sm">
      🕒
    </span>

    <div>
      <p className="text-sm font-medium text-[#3f6b58]">
        Operational status
      </p>

      <p className="mt-1 text-xs text-[#5f7a6d]">
        Current opening information
      </p>
    </div>
  </div>

  <span
    className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold tracking-wide ${
      place.status === "OPERATIONAL"
        ? "bg-[#1f5b45] text-white"
        : "bg-[#f4f1e7] text-[#7a5f3e]"
    }`}
  >
    {place.status ?? "Unknown"}
  </span>
</div>

  <div className="mt-4 max-h-[140px] overflow-y-auto pr-2">
    {[
      ["Monday", place.hours?.mon],
      ["Tuesday", place.hours?.tue],
      ["Wednesday", place.hours?.wed],
      ["Thursday", place.hours?.thu],
      ["Friday", place.hours?.fri],
      ["Saturday", place.hours?.sat],
      ["Sunday", place.hours?.sun],
    ].map(([day, value]) => (
      <div
        key={day}
        className="flex items-center justify-between border-b border-[#c5d9b3] py-2 text-sm text-[#365847]"
      >
        <span className="font-medium">{day}</span>
        <span>{value || "Not available"}</span>
      </div>
    ))}
</div>
    </div>

  
  </div>

  {/* Nearby amenities */}
<div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#0e5a43] via-[#17684f] to-[#2d7a63] p-8 shadow-sm ring-1 ring-[#d8d9cc] lg:col-span-7">
  <div className="pointer-events-none absolute -left-16 -top-16 h-48 w-48 rounded-full bg-white/10 blur-3xl" />
  <div className="pointer-events-none absolute bottom-0 right-0 h-56 w-56 rounded-full bg-[#d7c27a]/15 blur-3xl" />

  <div className="relative z-10">
    <p className="text-2xl font-semibold text-white">Nearby Amenities</p>
    <p className="mt-1 text-sm text-[#e7dfbf]">
      Helpful facilities around this place
    </p>

    <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
      {place.nearby_amenities?.public_toilets?.length ? (
        <div className="rounded-[1.5rem] border border-white/15 bg-white/10 p-5 text-center backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white/35 text-2xl text-white">
            🚻
          </div>
          <p className="text-base font-semibold text-white">Public Toilets</p>
          <p className="mt-1 text-sm text-white/70">
            {place.nearby_amenities.public_toilets.length} nearby
          </p>
        </div>
      ) : null}

      {place.nearby_amenities?.street_furniture?.length ? (
        <div className="rounded-[1.5rem] border border-white/15 bg-white/10 p-5 text-center backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white/35 text-2xl text-white">
            🪑
          </div>
          <p className="text-base font-semibold text-white">Street Furniture</p>
          <p className="mt-1 text-sm text-white/70">
            {place.nearby_amenities.street_furniture.length} nearby
          </p>
        </div>
      ) : null}

      <div className="rounded-[1.5rem] border border-white/15 bg-white/10 p-5 text-center backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white/35 text-2xl text-white">
          🌳
        </div>
        <p className="text-base font-semibold text-white">Green Space</p>
      </div>

      <div className="rounded-[1.5rem] border border-white/15 bg-white/10 p-5 text-center backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.08)]">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-white/35 text-2xl text-white">
          📍
        </div>
        <p className="text-base font-semibold text-white">
          {place.locality_name ?? "Suburb"}
        </p>
      </div>
    </div>
  </div>
</div>

  {/* Instead of map: Visit & contribute */}
<div className="rounded-[2rem] bg-white p-6 shadow-sm ring-1 ring-[#e7decd] lg:col-span-5">

  <div className="">
    <p className="text-sm font-semibold uppercase tracking-[0.1em] text-[#8c8f86]">
      Current mood
    </p>

    {place.mood_tags?.length ? (
      <div className="mt-3 flex flex-wrap gap-2">
        {place.mood_tags.map((tag) => (
          <div
            key={tag.tag_name}
            className="flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-semibold text-[#24463b] ring-1 ring-[#e6dccb]"
          >
            <span className="text-base">{tag.mood_emoji ?? getMoodEmoji(tag.tag_name)}</span>
            <span className="capitalize">{tag.tag_name}</span>
            <span className="rounded-full bg-[#1f5b45] px-2 py-0.5 text-xs text-white">
              {tag.count}
            </span>
          </div>
        ))}
      </div>
    ) : (
      <p className="mt-2 text-sm text-[#6d7671]">No mood tags yet.</p>
    )}
  </div>

  <div className="mt-5">
    <p className="mb-3 text-sm font-semibold uppercase tracking-[0.12em] text-[#8a7a5c]">
      Add your mood
    </p>

    <div className="space-y-3">
      <div className="relative">
        <button
          type="button"
          onClick={() => setIsMoodPickerOpen((open) => !open)}
          className="flex w-full items-center justify-between rounded-[1.25rem] border border-[#ddd5c7] bg-[#fbf8f1] px-4 py-3 text-left transition hover:bg-white"
        >
          <span className="flex items-center gap-3">
            {selectedMoodToSubmit ? (
              <>
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-xl ring-1 ring-[#ece3d3]">
                  {getMoodEmoji(selectedMoodToSubmit)}
                </span>
                <span className="font-medium capitalize text-[#24463b]">
                  {selectedMoodToSubmit}
                </span>
              </>
            ) : (
              <span className="text-sm text-[#7b847e]">Choose a mood tag</span>
            )}
          </span>

          <span className="text-xs text-[#7b847e]">▾</span>
        </button>

        {isMoodPickerOpen && (
          <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-20 max-h-72 overflow-y-auto rounded-[1.25rem] border border-[#e2d8c8] bg-white p-2 shadow-xl">
            {moodOptions.map((mood) => (
              <button
                key={mood.mood_id}
                type="button"
                onClick={() => {
                  setSelectedMoodToSubmit(mood.mood_name);
                  setIsMoodPickerOpen(false);
                }}
                className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left transition ${
                  selectedMoodToSubmit === mood.mood_name
                    ? "bg-[#edf4ee]"
                    : "hover:bg-[#f8f5ee]"
                }`}
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f8f5ee] text-xl ring-1 ring-[#ece3d3]">
                  {getMoodEmoji(mood.mood_name)}
                </span>

                <div>
                  <p className="font-semibold capitalize text-[#24463b]">
                    {mood.mood_name}
                  </p>
                  <p className="text-xs uppercase tracking-[0.08em] text-[#8a918d]">
                    mood tag
                  </p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <label className="flex items-center gap-3 rounded-xl bg-[#fbf8f1] px-4 py-3 text-sm text-[#4f5a56] ring-1 ring-[#ece3d3]">
        <input
          type="checkbox"
          checked={hasVisitedPlace}
          onChange={(event) => setHasVisitedPlace(event.target.checked)}
          className="h-4 w-4 accent-[#1f5b45]"
        />
        <span>I have been to this place</span>
      </label>

      <button
        type="button"
        onClick={handleAddMoodTag}
        disabled={isSubmittingMood || !selectedMoodToSubmit || !hasVisitedPlace}
        className="w-full rounded-full bg-[#0e5a43] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0a4634] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmittingMood ? "Adding..." : "Add mood"}
      </button>

      {moodSubmitMessage && (
        <p className="text-sm text-[#5f6a65]">{moodSubmitMessage}</p>
      )}
    </div>
  </div>
</div>
</section>
</div>
  );
}
