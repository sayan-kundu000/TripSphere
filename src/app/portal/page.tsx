"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, CheckCircle2, Lock, PlusCircle, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/Providers";

export default function PortalPage() {
  const { user, loginDemoRole } = useAuth();
  const [name, setName] = useState("Kyoto Bamboo Courtyard");
  const [city, setCity] = useState("Kyoto");
  const [country, setCountry] = useState("Japan");
  const [address, setAddress] = useState("19 Higashiyama-ku");
  const [description, setDescription] = useState(
    "Serene wooden ryokan suites near Kiyomizu-dera with cedar soaking tubs."
  );
  const [roomTypeName, setRoomTypeName] = useState("Cedar Tatami Suite");
  const [roomCode, setRoomCode] = useState("KYO-TAT");
  const [totalUnits, setTotalUnits] = useState(4);
  const [basePriceDollars, setBasePriceDollars] = useState(290);
  const [blockDate, setBlockDate] = useState(() =>
    new Date(Date.now() + 4 * 86400_000).toISOString().slice(0, 10)
  );
  const [blockUnits, setBlockUnits] = useState(1);
  const [selectedRoomId, setSelectedRoomId] = useState("rt_tokyo_deluxe");
  const [banner, setBanner] = useState<string | null>(null);

  const propsQuery = useQuery({
    queryKey: ["portal-properties"],
    queryFn: async () => {
      const res = await fetch("/api/v1/properties?pageSize=20");
      const json = await res.json();
      return json?.data?.items ?? [];
    },
  });

  const canManage = user && (user.role === "property_manager" || user.role === "admin");

  async function handleCreateProperty(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    const res = await fetch("/api/v1/portal/properties", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        city,
        country,
        timezone: "Asia/Tokyo",
        address,
        latitude: 35.0116,
        longitude: 135.7681,
        starRating: 5,
        description,
        amenities: ["High-Speed WiFi", "Private Bath", "Garden Tea Room"],
        roomTypeName,
        roomCode,
        maxGuests: 3,
        totalUnits,
        basePriceCents: basePriceDollars * 100,
      }),
    });
    const json = await res.json();
    if (!json.ok) {
      setBanner(`Error: ${json?.error?.message}`);
      return;
    }
    setBanner(`Created property '${json.data.property.name}' with 30 days of inventory!`);
    propsQuery.refetch();
  }

  async function handleBlockInventory(e: React.FormEvent) {
    e.preventDefault();
    setBanner(null);
    const res = await fetch("/api/v1/portal/inventory", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomTypeId: selectedRoomId,
        stayDate: blockDate,
        blockedUnits: blockUnits,
      }),
    });
    const json = await res.json();
    if (!json.ok) {
      setBanner(`Error: ${json?.error?.message}`);
      return;
    }
    setBanner(
      `Updated maintenance block on ${blockDate}: ${json.data.inventory.blockedUnits} unit(s) blocked.`
    );
  }

  async function handleReconcile(propertyId: string) {
    const res = await fetch(`/api/v1/portal/reconcile/${propertyId}`, { method: "POST" });
    const json = await res.json();
    if (json.ok) {
      setBanner(
        `Reconciled property ${propertyId}: ${json.data.correctedRows} stale inventory row(s) corrected.`
      );
      propsQuery.refetch();
    } else {
      setBanner(`Error: ${json?.error?.message}`);
    }
  }

  if (!canManage) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <Building2 className="mx-auto h-10 w-10 text-sky-700" />
          <h1 className="mt-3 text-xl font-extrabold text-slate-900">
            Property Manager Portal (RBAC Protected)
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Only authenticated Property Managers or Platform Administrators can create listings,
            block date inventory, and run channel reconciliation.
          </p>
          <button
            type="button"
            onClick={() => loginDemoRole("property_manager")}
            className="mt-5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            Switch to Property Manager (Elena Rossi)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-sky-700">
          Property Operations
        </span>
        <h1 className="text-2xl font-extrabold text-slate-900">
          Property Manager Inventory &amp; Portfolio Console
        </h1>
      </div>

      {banner && (
        <div className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm font-medium text-sky-900 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-sky-700" />
          {banner}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleCreateProperty}
          className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <PlusCircle className="h-4 w-4 text-orange-600" />
            Add Property &amp; Initial Room Inventory
          </h2>
          <div className="grid grid-cols-2 gap-3">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Property Name"
              className="col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              placeholder="Country"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Address"
              className="col-span-2 rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={roomTypeName}
              onChange={(e) => setRoomTypeName(e.target.value)}
              placeholder="Room Type Name"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value)}
              placeholder="Room Code"
              className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
            <label className="text-xs font-semibold text-slate-600">
              Total Units
              <input
                type="number"
                value={totalUnits}
                onChange={(e) => setTotalUnits(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
            <label className="text-xs font-semibold text-slate-600">
              Nightly Base ($ USD)
              <input
                type="number"
                value={basePriceDollars}
                onChange={(e) => setBasePriceDollars(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
          </div>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 cursor-pointer"
          >
            Publish Property &amp; Generate 30-Day Inventory
          </button>
        </form>

        <div className="space-y-6">
          <form
            onSubmit={handleBlockInventory}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Lock className="h-4 w-4 text-sky-700" />
              Maintenance Inventory Block Control
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <select
                value={selectedRoomId}
                onChange={(e) => setSelectedRoomId(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium"
              >
                <option value="rt_tokyo_deluxe">Shinjuku Skyline Deluxe</option>
                <option value="rt_tokyo_suite">Mount Fuji Corner Suite</option>
                <option value="rt_paris_atelier">Maison Seine Atelier</option>
                <option value="rt_nyc_loft">West Village Loft</option>
              </select>
              <input
                type="date"
                value={blockDate}
                onChange={(e) => setBlockDate(e.target.value)}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium"
              />
              <input
                type="number"
                min={0}
                max={10}
                value={blockUnits}
                onChange={(e) => setBlockUnits(Number(e.target.value))}
                className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium"
              />
            </div>
            <button
              type="submit"
              className="rounded-xl bg-orange-600 px-4 py-2 text-xs font-bold text-white hover:bg-orange-700 cursor-pointer"
            >
              Update Date Block
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">
              Active Portfolio &amp; Channel Sync
            </h2>
            <div className="mt-3 space-y-2.5 max-h-72 overflow-y-auto">
              {propsQuery.data?.map(
                (item: {
                  property: { id: string; name: string; city: string };
                  availableRooms: number;
                }) => (
                  <div
                    key={item.property.id}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">{item.property.name}</p>
                      <p className="text-slate-500">
                        {item.property.city} • {item.availableRooms} units currently free
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReconcile(item.property.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      <RefreshCw className="h-3 w-3" />
                      Reconcile
                    </button>
                  </div>
                )
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
