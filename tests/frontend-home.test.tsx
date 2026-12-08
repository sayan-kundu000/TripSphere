import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HomePage from "../src/app/page";
import { Providers } from "../src/components/Providers";

vi.stubGlobal(
  "fetch",
  vi.fn(async (url: string) => {
    if (String(url).includes("/api/v1/auth/me")) {
      return new Response(JSON.stringify({ ok: true, data: { user: null } }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        ok: true,
        data: {
          items: [
            {
              property: {
                id: "prop_tokyo_1",
                slug: "shinjuku-skyline-hotel",
                name: "Shinjuku Skyline Hotel",
                city: "Tokyo",
                country: "Japan",
                timezone: "Asia/Tokyo",
                starRating: 5,
                reviewScore: 4.9,
                reviewCount: 412,
                amenities: ["High-Speed WiFi", "Onsen Spa"],
                description: "Panoramic skyline stay.",
                imageUrl: "/images/tokyo-hotel.svg",
              },
              minPriceCents: 24000,
              availableRooms: 6,
              nights: 3,
              rankScore: 0.91,
              matchingRoomTypes: [],
            },
          ],
          pagination: { total: 1, page: 1, totalPages: 1 },
          searchContext: { nights: 3, rankingAssumptions: "weighted" },
          destinationAnalytics: [{ city: "Tokyo", count: 1, avgScore: 4.9 }],
        },
      }),
      { status: 200 }
    );
  })
);

describe("HomePage UI", () => {
  it("renders search form and fetched destination property cards", async () => {
    render(
      <Providers>
        <HomePage />
      </Providers>
    );
    expect(screen.getByLabelText(/Destination or Property/i)).toBeInTheDocument();
    expect(await screen.findByText(/Shinjuku Skyline Hotel/i)).toBeInTheDocument();
  });
});
