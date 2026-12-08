"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Calendar,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Users,
} from "lucide-react";

function offsetDay(days: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

interface SearchPropertyItem {
  property: {
    id: string;
    slug: string;
    name: string;
    city: string;
    country: string;
    timezone: string;
    starRating: number;
    reviewScore: number;
    reviewCount: number;
    amenities: string[];
    description: string;
    imageUrl: string;
  };
  minPriceCents: number;
  availableRooms: number;
  nights: number;
  rankScore: number;
  matchingRoomTypes: Array<{
    roomType: { id: string; name: string; maxGuests: number };
    availableUnits: number;
    startingNightlyCents: number;
  }>;
}

export default function HomePage() {
  const [destination, setDestination] = useState("");
  const [checkIn, setCheckIn] = useState(() => offsetDay(3));
  const [checkOut, setCheckOut] = useState(() => offsetDay(6));
  const [guests, setGuests] = useState(2);
  const [rooms, setRooms] = useState(1);
  const [minRating, setMinRating] = useState(0);
  const [amenity, setAmenity] = useState("");
  const [sortBy, setSortBy] = useState<"recommended" | "price_asc" | "price_desc" | "rating">(
    "recommended"
  );

  const queryParams = new URLSearchParams({
    destination,
    checkIn,
    checkOut,
    guests: String(guests),
    rooms: String(rooms),
    minRating: String(minRating),
    amenity,
    sortBy,
  });

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ["properties", destination, checkIn, checkOut, guests, rooms, minRating, amenity, sortBy],
    queryFn: async () => {
      const res = await fetch(`/api/v1/properties?${queryParams.toString()}`);
      const json = await res.json();
      if (!json.ok) throw new Error(json?.error?.message || "Failed to load properties");
      return json.data as {
        items: SearchPropertyItem[];
        pagination: { total: number; page: number; totalPages: number };
        searchContext: { nights: number; rankingAssumptions: string };
        destinationAnalytics: Array<{ city: string; count: number; avgScore: number }>;
      };
    },
  });

  const quickDestinations = ["All", "Tokyo", "Paris", "New York", "Bali", "Zurich", "Lisbon"];
  const amenityFilters = ["", "High-Speed WiFi", "Spa", "Pool", "River", "Terrace"];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      {/* Hero & Search Bar */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-900 via-sky-950 to-slate-900 p-6 sm:p-10 text-white shadow-xl">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-500/20 border border-sky-400/30 px-3 py-1 text-xs font-semibold text-sky-200">
            <Sparkles className="h-3.5 w-3.5" />
            Atomic Inventory Protection &amp; Decimal Pricing Engine
          </span>
          <h1 className="mt-4 text-3xl sm:text-4xl font-extrabold tracking-tight">
            Search verified stays with real-time room locks and transparent rates
          </h1>
          <p className="mt-2.5 text-sm sm:text-base text-slate-300">
            Compare flexible and advance rate plans across global destinations, hold inventory
            safely without double bookings, and manage digital itineraries end-to-end.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            refetch();
          }}
          className="mt-7 grid grid-cols-1 gap-3 rounded-2xl bg-white p-4 text-slate-900 shadow-lg sm:grid-cols-2 lg:grid-cols-6"
        >
          <div className="lg:col-span-2">
            <label htmlFor="dest-input" className="block text-xs font-semibold text-slate-500">
              Destination or Property
            </label>
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
              <MapPin className="h-4 w-4 text-slate-400" />
              <input
                id="dest-input"
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                placeholder="Tokyo, Paris, Bali..."
                className="w-full text-sm font-medium outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="checkin-input" className="block text-xs font-semibold text-slate-500">
              Check-in
            </label>
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
              <Calendar className="h-4 w-4 text-slate-400" />
              <input
                id="checkin-input"
                type="date"
                value={checkIn}
                onChange={(e) => setCheckIn(e.target.value)}
                className="w-full text-sm font-medium outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="checkout-input" className="block text-xs font-semibold text-slate-500">
              Check-out
            </label>
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
              <Calendar className="h-4 w-4 text-slate-400" />
              <input
                id="checkout-input"
                type="date"
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
                className="w-full text-sm font-medium outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="guests-select" className="block text-xs font-semibold text-slate-500">
              Guests &amp; Rooms
            </label>
            <div className="mt-1 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2">
              <Users className="h-4 w-4 text-slate-400" />
              <select
                id="guests-select"
                value={guests}
                onChange={(e) => setGuests(Number(e.target.value))}
                className="w-full text-sm font-medium outline-none bg-transparent"
              >
                {[1, 2, 3, 4, 5].map((g) => (
                  <option key={g} value={g}>
                    {g} Guest{g > 1 ? "s" : ""}
                  </option>
                ))}
              </select>
              <select
                aria-label="Number of rooms"
                value={rooms}
                onChange={(e) => setRooms(Number(e.target.value))}
                className="text-sm font-medium outline-none bg-transparent border-l border-slate-200 pl-2"
              >
                {[1, 2, 3].map((r) => (
                  <option key={r} value={r}>
                    {r} Rm
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-bold text-white shadow hover:bg-orange-700 cursor-pointer"
            >
              <Search className="h-4 w-4" />
              Search Stays
            </button>
          </div>
        </form>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs text-slate-400">Popular destinations:</span>
          {quickDestinations.map((city) => {
            const val = city === "All" ? "" : city;
            const active = destination.toLowerCase() === val.toLowerCase();
            return (
              <button
                key={city}
                type="button"
                onClick={() => setDestination(val)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-white text-slate-900"
                    : "bg-white/10 text-slate-200 hover:bg-white/20"
                }`}
              >
                {city}
              </button>
            );
          })}
        </div>
      </section>

      {/* Filters & Analytics Bar */}
      <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            <SlidersHorizontal className="h-4 w-4" />
            Filters:
          </span>

          <select
            aria-label="Minimum guest rating"
            value={minRating}
            onChange={(e) => setMinRating(Number(e.target.value))}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value={0}>Any Rating</option>
            <option value={4.7}>4.7+ Exceptional</option>
            <option value={4.8}>4.8+ Top Tier</option>
          </select>

          <select
            aria-label="Filter by amenity"
            value={amenity}
            onChange={(e) => setAmenity(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            {amenityFilters.map((a) => (
              <option key={a || "all"} value={a}>
                {a ? `Amenity: ${a}` : "All Amenities"}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort results"
            value={sortBy}
            onChange={(e) =>
              setSortBy(
                e.target.value as "recommended" | "price_asc" | "price_desc" | "rating"
              )
            }
            className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700"
          >
            <option value="recommended">Sort: Recommended Score</option>
            <option value="price_asc">Sort: Price Low to High</option>
            <option value="price_desc">Sort: Price High to Low</option>
            <option value="rating">Sort: Guest Rating</option>
          </select>
        </div>

        {data?.destinationAnalytics && data.destinationAnalytics.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">
              {data.pagination.total} stays available ({data.searchContext.nights} nights):
            </span>
            {data.destinationAnalytics.slice(0, 4).map((d) => (
              <span
                key={d.city}
                className="rounded-md bg-slate-100 px-2 py-1 font-medium text-slate-700"
              >
                {d.city}: ★ {d.avgScore}
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Results Grid */}
      <section className="mt-8">
        {isLoading && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-800"
          >
            {(error as Error).message}
          </div>
        )}

        {!isLoading && !error && data && data.items.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <h2 className="text-lg font-bold text-slate-900">No properties match your filters</h2>
            <p className="mt-1 text-sm text-slate-500">
              Try widening your destination search, lowering the guest count, or clearing amenities.
            </p>
            <button
              type="button"
              onClick={() => {
                setDestination("");
                setMinRating(0);
                setAmenity("");
              }}
              className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              Reset All Filters
            </button>
          </div>
        )}

        {!isLoading && data && data.items.length > 0 && (
          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            {data.items.map((item) => {
              const prop = item.property;
              const detailHref = `/properties/${prop.slug}?checkIn=${checkIn}&checkOut=${checkOut}&guests=${guests}&rooms=${rooms}`;
              return (
                <article
                  key={prop.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md"
                >
                  <div className="relative h-48 overflow-hidden bg-slate-900">
                    <img
                      src={prop.imageUrl}
                      alt={`${prop.name} in ${prop.city}`}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <span className="absolute top-3 left-3 rounded-full bg-slate-950/80 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">
                      Rank Score {(item.rankScore * 100).toFixed(0)}
                    </span>
                    <span className="absolute top-3 right-3 rounded-full bg-emerald-600/95 px-2.5 py-1 text-[11px] font-bold text-white">
                      {item.availableRooms} rooms free
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-sky-700">
                            {prop.city}, {prop.country}
                          </p>
                          <h2 className="mt-0.5 text-lg font-bold text-slate-900">{prop.name}</h2>
                        </div>
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-50 border border-amber-200 px-2 py-1 text-xs font-bold text-amber-800">
                          <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                          {prop.reviewScore.toFixed(1)}
                        </span>
                      </div>

                      <p className="mt-2 line-clamp-2 text-xs text-slate-600">
                        {prop.description}
                      </p>

                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {prop.amenities.slice(0, 3).map((am) => (
                          <span
                            key={am}
                            className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700"
                          >
                            {am}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-5 flex items-end justify-between border-t border-slate-100 pt-4">
                      <div>
                        <span className="text-[11px] font-medium text-slate-500">
                          Avg nightly incl. tax
                        </span>
                        <p className="text-xl font-extrabold text-slate-900">
                          ${(item.minPriceCents / 100).toFixed(0)}
                          <span className="text-xs font-normal text-slate-500"> / night</span>
                        </p>
                      </div>
                      <Link
                        href={detailHref}
                        className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-sky-800 transition-colors"
                      >
                        View Rooms
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
