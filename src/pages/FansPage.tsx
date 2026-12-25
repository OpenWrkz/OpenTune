import { FloppyDisk } from "@phosphor-icons/react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { saveFanCurve } from "../api";
import FanChart from "../components/FanChart";
import { Notice, PageHeader, Slider, type NoticeKind } from "../components/ui";
import type { FanCurvePoint, GpuSnapshot, ProfileStore, SafetyState } from "../types";

interface Props {
  gpu: GpuSnapshot | null;
  store: ProfileStore;
  safety: SafetyState | null;
  serviceConnected: boolean;
  onStoreChange: (store: ProfileStore) => void;
  onSafetyChange: (safety: SafetyState) => void;
}

const DEFAULT_POINTS: FanCurvePoint[] = [
  { temp_c: 35, fan_pct: 30 },
  { temp_c: 55, fan_pct: 45 },
  { temp_c: 70, fan_pct: 68 },
  { temp_c: 80, fan_pct: 88 },
  { temp_c: 85, fan_pct: 100 },
];

export default function FansPage({ gpu, store, safety, serviceConnected, onStoreChange, onSafetyChange }: Props) {
  // Stock Default always leaves the fans to the driver.
  const editable = store.profiles.filter((p) => p.id !== "default");
  const [profileId, setProfileId] = useState("");
  const profile =
    editable.find((p) => p.id === profileId) ??
    editable.find((p) => p.id === store.active_profile_id) ??
    editable[0];

  const [points, setPoints] = useState(DEFAULT_POINTS);
  const [hysteresis, setHysteresis] = useState(3);
  const [floorPct, setFloorPct] = useState(30);
  const [overrideC, setOverrideC] = useState(85);
  const [notice, setNotice] = useState<{ kind: NoticeKind; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Start from what is saved, so saving never overwrites it with defaults.
  const savedCurve = JSON.stringify(profile?.fan_curve);
  useEffect(() => {
    if (!profile) return;
    const saved = [...profile.fan_curve.points].sort((a, b) => a.temp_c - b.temp_c);
    setPoints(saved.length > 1 ? saved : DEFAULT_POINTS);
    setHysteresis(profile.fan_curve.hysteresis_c);
  }, [profile?.id, savedCurve]);

  useEffect(() => {
    if (!safety) return;
    setFloorPct(safety.config.fan_floor_pct);
    setOverrideC(safety.config.thermal_override_c);
  }, [safety?.config.fan_floor_pct, safety?.config.thermal_override_c]);

  const save = async () => {
    if (!profile) return;
    setBusy(true);
    try {
      onStoreChange(
        await saveFanCurve(profile.id, { points, hysteresis_c: hysteresis }, floorPct, overrideC)
      );
      if (safety) {
        onSafetyChange({
          ...safety,
          config: { ...safety.config, fan_floor_pct: floorPct, thermal_override_c: overrideC },
        });
      }
      setNotice({
        kind: "ok",
        text:
          profile.id === store.active_profile_id
            ? `Saved to ${profile.name}.`
            : `Saved to ${profile.name}. Apply that profile to start using it.`,
      });
    } catch (e) {
      setNotice({ kind: "error", text: String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader
        title="fan curve"
        action={
          <div className="flex items-center gap-2.5">
            <select
              aria-label="Profile to edit"
              value={profile?.id ?? ""}
              onChange={(e) => {
                setProfileId(e.target.value);
                setNotice(null);
              }}
              className="ed-input cursor-pointer !rounded-full"
            >
              {editable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <motion.button whileTap={{ scale: 0.96 }} onClick={save} disabled={busy || !profile} className="ed-btn-primary">
              <FloppyDisk size={14} />
              Save curve
            </motion.button>
          </div>
        }
      >
        Drag the points. At {overrideC} °C and above, the driver takes the fans back.
      </PageHeader>

      <Notice kind={notice?.kind ?? "ok"}>{notice?.text}</Notice>
      {!serviceConnected && !notice && (
        <Notice kind="warn">
          The background service isn't running, so saved curves won't move your fans yet. In a terminal
          opened as administrator, run <span className="font-mono-data">opentune-service.exe --install</span>,
          then <span className="font-mono-data">sc.exe start OpenTuneService</span>.
        </Notice>
      )}

      <div className="grid gap-10 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <FanChart
            points={points}
            floorPct={floorPct}
            overrideC={overrideC}
            tempC={gpu?.temp_c ?? null}
            onChange={setPoints}
          />
        </div>
        <div
          className="space-y-7 border-t pt-6 lg:col-span-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-2"
          style={{ borderColor: "var(--ed-grid)" }}
        >
          <Setting label="Minimum speed" value={`${floorPct}%`} hint="The fans never run slower than this.">
            <Slider label="Minimum fan speed" min={0} max={60} value={floorPct} onChange={setFloorPct} />
          </Setting>
          <Setting label="Driver takeover" value={`${overrideC} °C`} hint="A safety limit. The driver cools the card from here up.">
            <Slider label="Driver takeover temperature" min={70} max={92} value={overrideC} onChange={setOverrideC} />
          </Setting>
          <Setting label="Hysteresis" value={`${hysteresis} °C`} hint="How far it must cool before the fans slow down.">
            <Slider label="Hysteresis" min={0} max={10} value={hysteresis} onChange={setHysteresis} />
          </Setting>
        </div>
      </div>
    </div>
  );
}

function Setting({ label, value, hint, children }: { label: string; value: string; hint: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex justify-between text-sm font-medium">
        <span>{label}</span>
        <span className="font-mono-data">{value}</span>
      </div>
      {children}
      <p className="mt-0.5 text-xs" style={{ color: "var(--ed-faint)" }}>
        {hint}
      </p>
    </div>
  );
}
