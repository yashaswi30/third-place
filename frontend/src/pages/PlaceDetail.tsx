import { useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { moodTagsOptions, placeDetailOptions } from "@/queries/places";
import Navbar from "@/components/Navbar";
import { PlaceHistoricalTrafficSection } from "@/components/PlaceHistoricalTrafficSection";
import { getSavedPlannerPayload } from "@/lib/aiPlannerStorage";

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

  const {
    data: place,
    isLoading,
    isError,
  } = useQuery(placeDetailOptions(placeId ?? ""));

  const todayKey = useMemo(() => getTodayKey(), []);

  const queryClient = useQueryClient();

  const [selectedMoodToSubmit, setSelectedMoodToSubmit] = useState("");
  const [isSubmittingMood, setIsSubmittingMood] = useState(false);
  const [moodSubmitMessage, setMoodSubmitMessage] = useState("");
  const [isMoodPickerOpen, setIsMoodPickerOpen] = useState(false);
  const { data: moodOptions = [] } = useQuery(moodTagsOptions());
  const [hasVisitedPlace, setHasVisitedPlace] = useState(false);

  const handleBuildPlan = () => {
  if (!place?.place_id) return;

  const anchor = {
    type: "place" as const,
    id: String(place.place_id),
  };

  const selectedItem = {
    ...place,
    candidate_type: "place" as const,
    candidate_id: String(place.place_id),
  };

  const savedPayload = getSavedPlannerPayload();

  // user already answered ai Planner
  if (savedPayload) {
    navigate("/itinerary", {
      state: {
        anchor,
        plannerAnswers: savedPayload,
        selectedItem,
      },
    });
    return;
  }

  // user has not answered ai Planner yet
  navigate("/ai-planner", {
    state: {
      forcePlanner: true,
      openPlanner: true,
      afterPlannerRedirect: "itinerary",
      pendingAnchor: anchor,
      pendingSelectedItem: selectedItem,
    },
  });
};

  const handleAddMoodTag = async () => {
    if (!place?.place_id) return;

    if (!selectedMoodToSubmit) {
      setMoodSubmitMessage("Please choose a mood tag first.");
      return;
    }

    setMoodSubmitMessage("");
    setIsSubmittingMood(true);

    try {
      const position = await new Promise<GeolocationPosition>(
        (resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
          });
        },
      );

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
      <div className="min-h-screen bg-[#ffffff] text-[#24463b]">
        <Navbar />
        <main className="mx-auto max-w-[1200px] px-6 py-8">
          <p className="text-lg font-semibold">Loading place details...</p>
        </main>
      </div>
    );
  }

  if (isError || !place) {
    return (
      <div className="min-h-screen bg-[#ffffff] text-[#24463b]">
        <Navbar />
        <main className="mx-auto max-w-[1200px] px-6 py-8">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="mb-6 inline-flex items-center gap-2 rounded-full border border-[#d8e2d1] bg-[#f2f4ec] px-4 py-2 text-sm font-semibold text-[#163b2d] shadow-sm transition hover:bg-[#eef3e7]"
          >
            <span>←</span>
            <span>Back</span>
          </button>
          <p className="text-lg font-semibold">Could not load place details.</p>
        </main>
      </div>
    );
  }

  const photoUrl =
    place.place_first_photo_ref &&
    place.place_first_photo_ref.startsWith("http")
      ? place.place_first_photo_ref
      : "/placeholder-place.jpg";

  const amenityCards = [
    place.nearby_amenities?.public_toilets?.length
      ? {
          key: "toilets",
          icon: "🚻",
          title: "Public Toilets",
          subtitle: `${place.nearby_amenities.public_toilets.length} nearby`,
        }
      : null,
    place.nearby_amenities?.street_furniture?.length
      ? {
          key: "furniture",
          icon: "🪑",
          title: "Street Furniture",
          subtitle: `${place.nearby_amenities.street_furniture.length} nearby`,
        }
      : null,
  ].filter(Boolean) as Array<{
    key: string;
    icon: string;
    title: string;
    subtitle: string;
  }>;
  return (
    <div className="min-h-screen bg-[#f8f8f6] text-[#1f2f28]">
      <Navbar />

      <main className="mx-auto max-w-[1280px] px-6 py-8">
        {/* Top heading row */}
        <section>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between mt-18">
            <div className="flex flex-row gap-4">
              <div className="mb-5">
                <button
                  type="button"
                  onClick={() => navigate(-1)}
                  className="inline-flex items-center mt-5 gap-2 rounded-full border border-[#d8ddd6] bg-white px-4 py-2 text-sm font-semibold text-[#1f3b2f] transition hover:bg-[#f2f5ef]"
                >
                  <span>←</span>
                  <span>Back</span>
                </button>
              </div>
              <div>
                <h1 className="text-4xl font-bold tracking-[-0.03em] text-[#18261f]">
                  {place.place_name ?? "Unnamed place"}
                </h1>

                <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#54635b]">
                  {place.place_rating ? (
                    <span>
                      <span className="ml-1 text-[#d4a400]">★ </span>
                      {place.place_rating}
                    </span>
                  ) : null}

                  {place.place_total_reviews ? (
                    <span>({place.place_total_reviews} reviews)</span>
                  ) : null}

                  {(place.place_rating || place.place_total_reviews) && (
                    <span>·</span>
                  )}

                  {place.category_name ? (
                    <span>{place.category_name}</span>
                  ) : null}

                  {place.locality_name ? (
                    <>
                      <span>in</span>
                      <span>
                        {place.locality_name}
                        {place.postcode ? `, ${place.postcode}` : ""}
                      </span>
                    </>
                  ) : null}

                  <span>·</span>

                  <span className="text-[#1f7a34]">
                    {formatStatus(place.status)}
                  </span>
                </div>
              </div>
            </div>

            

            <div className="mt-5 flex flex-wrap gap-3">

              <button
  type="button"
  onClick={handleBuildPlan}
  className="inline-flex items-center justify-center rounded-full bg-[#0f3b2f] px-6 py-3 text-sm font-semibold text-[#ffffff] transition hover:-translate-y-0.5 hover:bg-[#d99218] hover:shadow-md"
>
  Build my plan
</button>

              {place.place_google_maps_url && (
                <a
                  href={place.place_google_maps_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-full border-1 border-gray-300 bg-white px-6 py-3.5 text-sm font-semibold text-[#0f3b2f] transition hover:border-[#0a4634]"
                >
                  <span>↗</span>
                  <span>Get Directions</span>
                </a>
              )}

            </div>
          </div>
        </section>

        <section className="mt-8 grid gap-6 lg:grid-cols-[1.45fr_0.9fr_0.9fr]">
          {/* LEFT: IMAGE + DESCRIPTION + AMENITY CARDS */}
          <div>
            <img
              src={photoUrl}
              alt={place.place_name ?? "Place"}
              className="h-[360px] w-full rounded-[1.75rem] object-cover"
            />

            <div className="my-3 pt-3">
              <p className="max-w-[840px] text-base leading-8 text-[#46554d]">
                {place.place_description ||
                  "No description available for this place yet."}
              </p>
            </div>

            {amenityCards.length > 0 ? (
              <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:gap-4">
                {amenityCards.map((item) => (
                  <div
                    key={item.key}
                    className="flex min-w-0 flex-1 items-center gap-4 rounded-[1rem] bg-white px-4 py-3 shadow-[0_1px_0_rgba(24,38,31,0.06)] ring-1 ring-[#e5ebe3]"
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#dce8cf] text-lg">
                      {item.icon}
                    </div>

                    <div className="min-w-0">
                      <p className="font-semibold text-[#163b2d]">
                        {item.title}
                      </p>
                      <p className="text-sm text-[#6b7a72]">{item.subtitle}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          {/* MIDDLE: CURRENT MOOD */}
          <div className="rounded-[1.75rem] bg-[#f1f4ee] p-5">
            <h2 className="text-2xl font-semibold text-[#18261f]">
              How People Feel Here
            </h2>

            <div className="mt-4 rounded-[1.25rem] bg-[#f7f9f5] p-4">
              {place.mood_tags?.length ? (
                <div className="space-y-3">
                  {place.mood_tags.map((tag) => (
                    <div
                      key={tag.tag_name}
                      className="flex items-center justify-between rounded-[1rem] bg-white px-4 py-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#d9ecdb] text-lg">
                          {tag.mood_emoji ?? getMoodEmoji(tag.tag_name)}
                        </div>

                        <div>
                          <p className="font-semibold capitalize text-[#163b2d]">
                            {tag.tag_name}
                          </p>
                          <p className="text-sm text-[#64736b]">
                            {tag.count}{" "}
                            {tag.count === 1
                              ? "person feels this way"
                              : "people feel this way"}
                          </p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-[#6b786f]">No mood tags yet.</p>
              )}
            </div>

            <div className="mt-4">
              <p className="mb-3 text-xs font-semibold uppercase tracking-[0.12em] text-[#76857b]">
                How do you feel?
              </p>

              <div className="space-y-3">
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsMoodPickerOpen((open) => !open)}
                    className="flex w-full items-center justify-between rounded-[1rem] border border-[#d8e0d7] bg-white px-4 py-3 text-left transition hover:bg-[#f5f8f3]"
                  >
                    <span className="flex items-center gap-3">
                      {selectedMoodToSubmit ? (
                        <>
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#dce8cf] text-xl">
                            {getMoodEmoji(selectedMoodToSubmit)}
                          </span>
                          <span className="font-medium capitalize text-[#163b2d]">
                            {selectedMoodToSubmit}
                          </span>
                        </>
                      ) : (
                        <span className="text-sm text-[#6b7a72]">
                          Choose a mood tag
                        </span>
                      )}
                    </span>

                    <span className="text-xs text-[#6b7a72]">▾</span>
                  </button>

                  {isMoodPickerOpen && (
                    <div className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-20 max-h-72 overflow-y-auto rounded-[1rem] border border-[#d8e2d1] bg-white p-2 shadow-[0_8px_24px_rgba(20,40,30,0.08)]">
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
                              : "hover:bg-[#f7faf4]"
                          }`}
                        >
                          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#dce8cf] text-xl">
                            {getMoodEmoji(mood.mood_name)}
                          </span>

                          <div>
                            <p className="font-semibold capitalize text-[#163b2d]">
                              {mood.mood_name}
                            </p>
                            <p className="text-xs uppercase tracking-[0.08em] text-[#7a887f]">
                              mood tag
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <label className="flex items-center gap-3 rounded-xl bg-white px-4 py-3 text-sm text-[#4f5a56]">
                  <input
                    type="checkbox"
                    checked={hasVisitedPlace}
                    onChange={(event) =>
                      setHasVisitedPlace(event.target.checked)
                    }
                    className="h-4 w-4 accent-[#1f5b45]"
                  />
                  <span>I have been to this place</span>
                </label>

                <button
                  type="button"
                  onClick={handleAddMoodTag}
                  disabled={
                    isSubmittingMood ||
                    !selectedMoodToSubmit ||
                    !hasVisitedPlace
                  }
                  className="w-full rounded-[1rem] bg-[#0e5a43] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#0a4634] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isSubmittingMood ? "Adding..." : "Add mood"}
                </button>

                {moodSubmitMessage && (
                  <p className="text-sm text-[#5f6a65]">{moodSubmitMessage}</p>
                )}
              </div>
            </div>
          </div>

          {/* RIGHT: HOURS + POPULAR TIMES */}
          <div className="flex flex-col gap-4">
            <div className="rounded-[1.75rem] bg-[#f1f4ee] p-5">
              <h3 className="text-2xl font-semibold text-[#18261f]">
                Operational Hours
              </h3>

              <div className="mt-4 max-h-[230px] overflow-y-auto rounded-[1.25rem] bg-[#f7f9f5] p-4">
                <div className="space-y-2">
                  {dayLabels.map((dayKey) => {
                    const isToday = dayKey === todayKey;

                    return (
                      <div
                        key={dayKey}
                        className={`flex items-center justify-between rounded-[0.95rem] px-4 py-3 text-sm ${
                          isToday
                            ? "bg-[#dce8cf] text-[#163b2d]"
                            : "bg-white text-[#4d5c54]"
                        }`}
                      >
                        <span>{weekdayLabels[dayKey]}</span>
                        <span className="font-medium">
                          {place.hours?.[dayKey] || "Closed"}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <PlaceHistoricalTrafficSection placeId={place.place_id} />
          </div>
        </section>
      </main>
    </div>
  );
}
