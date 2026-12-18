import {
  initialize,
  type ActivationContext,
  type Handle,
  MidiTrack,
  Device,
  DeviceParameter,
} from "@ableton-extensions/sdk";

import dialInterface from "./dial.html";

const EXCLUDED_PARAMS = new Set([
  "Device On",
  "Volume",
  "Octave",
  "Semitone",
  "OSC1 Octave",
  "OSC1 Semi",
  "OSC2 Octave",
  "OSC2 Semi",
  "Voices", // traité séparément — max index 5 = 16 voix
]);

const OSC_ON_PARAMS    = ["OSC1 On/Off", "OSC2 On/Off"];
const FILTER_ON_PARAMS = ["F1 On/Off", "F2 On/Off"];
const AMP_ON_PARAMS    = ["AMP1 On/Off", "AMP2 On/Off"];
const LFO_ON_PARAMS    = ["LFO1 On/Off", "LFO2 On/Off"];
const NOISE_ON_PARAM   = "Noise On/Off";
const UNISON_ON_PARAM  = "Unison On/Off";
const VIB_ON_PARAM     = "Vib On/Off";
const GLIDE_ON_PARAM   = "Glide On/Off";

const VOLUME_MAX = 0.50; // ≈ -12dB

function randomizeParam(param: DeviceParameter<"1.0.0">, intensity: number): number {
  const range = param.max - param.min;
  if (param.isQuantized) {
    const items = param.valueItems;
    const count = items.length > 0 ? items.length : Math.round(range) + 1;
    const randomIndex = Math.floor(Math.random() * count);
    return param.min + randomIndex;
  }
  const center = (param.min + param.max) / 2;
  const targetRandom = param.min + Math.random() * range;
  return center + (targetRandom - center) * intensity;
}

export async function activate(activation: ActivationContext) {
  const context = initialize(activation, "1.0.0");

  context.commands.registerCommand("analog.randomize", async (arg: unknown) => {
    const handle = arg as Handle;
    const track = context.getObjectFromHandle(handle, MidiTrack);

    const analogDevices = track.devices.filter((d: Device<"1.0.0">) => {
      const names = new Set(d.parameters.map((p: DeviceParameter<"1.0.0">) => p.name));
      return names.has("OSC1 On/Off") && names.has("F1 On/Off") && names.has("AMP1 On/Off") && names.has("LFO1 On/Off");
    });

    if (analogDevices.length === 0) {
      console.log(`[Analog Randomizer] Aucun Analog sur "${track.name}".`);
      return;
    }

    let result: string;
    try {
      result = await context.ui.showModalDialog(
        `data:text/html,${encodeURIComponent(dialInterface)}`,
        320,
        340
      );
    } catch {
      console.log("[Analog Randomizer] Annulé.");
      return;
    }

    // null = Annuler ; tout autre retour invalide du dialogue annule aussi, au lieu de planter
    let intensity: number;
    try {
      const parsed = JSON.parse(result) as { intensity?: unknown };
      if (typeof parsed?.intensity !== "number" || !Number.isFinite(parsed.intensity)) throw new Error();
      intensity = Math.min(1, Math.max(0, parsed.intensity));
    } catch {
      console.log("[Analog Randomizer] Annulé.");
      return;
    }

    for (const device of analogDevices) {
      const allParams = device.parameters;

      const oscOnParams    = allParams.filter((p: DeviceParameter<"1.0.0">) => OSC_ON_PARAMS.includes(p.name));
      const filterOnParams = allParams.filter((p: DeviceParameter<"1.0.0">) => FILTER_ON_PARAMS.includes(p.name));
      const ampOnParams    = allParams.filter((p: DeviceParameter<"1.0.0">) => AMP_ON_PARAMS.includes(p.name));
      const lfoOnParams    = allParams.filter((p: DeviceParameter<"1.0.0">) => LFO_ON_PARAMS.includes(p.name));
      const noiseOnParam   = allParams.find((p: DeviceParameter<"1.0.0">) => p.name === NOISE_ON_PARAM);
      const unisonOnParam  = allParams.find((p: DeviceParameter<"1.0.0">) => p.name === UNISON_ON_PARAM);
      const vibOnParam     = allParams.find((p: DeviceParameter<"1.0.0">) => p.name === VIB_ON_PARAM);
      const glideOnParam   = allParams.find((p: DeviceParameter<"1.0.0">) => p.name === GLIDE_ON_PARAM);
      const volumeParam    = allParams.find((p: DeviceParameter<"1.0.0">) => p.name === "Volume");
      const voicesParam    = allParams.find((p: DeviceParameter<"1.0.0">) => p.name === "Voices");

      const specialParams = new Set([
        ...OSC_ON_PARAMS, ...FILTER_ON_PARAMS, ...AMP_ON_PARAMS, ...LFO_ON_PARAMS,
        NOISE_ON_PARAM, UNISON_ON_PARAM, VIB_ON_PARAM, GLIDE_ON_PARAM,
      ]);

      const randomizableParams = allParams.filter(
        (p: DeviceParameter<"1.0.0">) => !EXCLUDED_PARAMS.has(p.name) && !specialParams.has(p.name)
      );

      await context.withinTransaction(() =>
        Promise.all([
          // 1. Paramètres normaux
          ...randomizableParams.map(async (param: DeviceParameter<"1.0.0">) => {
            try {
              await param.setValue(randomizeParam(param, intensity));
            } catch (e) {
              console.log(`  ✗ ${param.name}: skipped (${e})`);
            }
          }),
          // 2. OSC — 75% ON
          ...oscOnParams.map(async (p: DeviceParameter<"1.0.0">) => p.setValue(Math.random() < 0.25 ? 0 : 1)),
          // 3. Filtres — 75% ON
          ...filterOnParams.map(async (p: DeviceParameter<"1.0.0">) => p.setValue(Math.random() < 0.25 ? 0 : 1)),
          // 4. AMP — toujours ON
          ...ampOnParams.map(async (p: DeviceParameter<"1.0.0">) => p.setValue(1)),
          // 5. LFOs — 60% ON
          ...lfoOnParams.map(async (p: DeviceParameter<"1.0.0">) => p.setValue(Math.random() < 0.4 ? 0 : 1)),
          // 6. Noise — 30% ON
          ...(noiseOnParam  ? [noiseOnParam.setValue(Math.random()  < 0.7  ? 0 : 1)] : []),
          // 7. Unison — 40% ON
          ...(unisonOnParam ? [unisonOnParam.setValue(Math.random() < 0.6  ? 0 : 1)] : []),
          // 8. Vibrato — 20% ON
          ...(vibOnParam    ? [vibOnParam.setValue(Math.random()    < 0.8  ? 0 : 1)] : []),
          // 9. Glide — 20% ON
          ...(glideOnParam  ? [glideOnParam.setValue(Math.random()  < 0.8  ? 0 : 1)] : []),
        ])
      );

      // 10. Garantir au moins un OSC actif
      const oscOnValues = await Promise.all(oscOnParams.map((p: DeviceParameter<"1.0.0">) => p.getValue()));
      if (!oscOnValues.some((v) => v > 0)) {
        const osc1 = oscOnParams.find((p: DeviceParameter<"1.0.0">) => p.name === "OSC1 On/Off");
        if (osc1) await osc1.setValue(1);
        console.log("[Analog Randomizer] Aucun OSC actif — OSC1 forcé à ON.");
      }

      // 11. Volume -12dB
      if (volumeParam) await volumeParam.setValue(VOLUME_MAX);

      // 12. Voices — randomisé entre index 0 et 5 (max 16 voix)
      if (voicesParam) await voicesParam.setValue(Math.floor(Math.random() * 6));

      console.log(`[Analog Randomizer] ✓ "${track.name}" — ${Math.round(intensity * 100)}% — volume -12dB.`);
    }
  });

  context.ui.registerContextMenuAction(
    "MidiTrack",
    "Randomize Analog",
    "analog.randomize"
  );

  console.log("[Analog Randomizer] Activé.");
}
