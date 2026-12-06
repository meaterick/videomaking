import { z } from "zod";

// =============================================================================
// reel.json — the single source of truth for one reel.
// Everything else (voice, captions, music, footsteps, camera, render) is
// derived from it by the factory. See docs/SPEC.md for the guide.
// =============================================================================

const V2 = z.tuple([z.number(), z.number()]);
const V3 = z.tuple([z.number(), z.number(), z.number()]);

/** A point in the world: a mark/actor/prop name ("door", "boss", "boss.head", "clock") or coordinates. */
export const Target = z.union([z.string().min(1), V3]);
/** A place on the floor: a mark/actor/prop name or [x, z] / [x, y, z]. */
export const Place = z.union([z.string().min(1), V2, V3]);

export const LineSpec = z
  .object({
    who: z.string().describe('actor id or "narrator"'),
    text: z.string().min(1).describe("spoken Korean text (sent to TTS)"),
    show: z.string().optional().describe("caption text if it should differ from the spoken text"),
    at: z.number().min(0).optional().describe("seconds after the beat starts (default: right after the previous line)"),
    speed: z.number().min(0.7).max(1.5).optional().describe("TTS speed (default: actor/narrator speed)"),
    caption: z.boolean().optional().describe("show as caption (default true)"),
  })
  .strict();

const Hand = z.enum(["L", "R", "both"]);

export const ActionSpec = z
  .object({
    at: z.number().min(0).default(0).describe("seconds after the beat starts"),
    who: z.string().optional().describe("actor this action applies to"),
    // --- actor: body
    pose: z.string().optional().describe("named pose (see CATALOG)"),
    fade: z.number().min(0).max(3).optional().describe("blend time into the pose/face, seconds"),
    face: z.string().optional().describe("named expression (see CATALOG)"),
    look: z.union([Target, z.literal("auto")]).optional().describe('gaze target: "camera", actor, actor.head, prop, [x,y,z], or "auto"'),
    eyes: Target.optional().describe("move only the eyes (side-eye), head keeps its target"),
    // --- actor: moving around
    walk: z.union([Place, z.array(Place)]).optional().describe("walk to a place (or through waypoints)"),
    run: z.union([Place, z.array(Place)]).optional(),
    sneak: z.union([Place, z.array(Place)]).optional(),
    face_to: z.union([z.number(), Target]).optional().describe("final facing after a walk, or turn in place: degrees (0 = toward the default camera, +z) or a target"),
    sit: z.string().optional().describe("sit on a seat prop (walks there first if needed)"),
    stand: z.boolean().optional().describe("stand up from the seat"),
    jump: z.number().min(0.05).max(1).optional().describe("jump in place, height in metres"),
    // --- actor: hands
    reach: z.object({ to: Target, hand: Hand.default("R"), dur: z.number().min(0.2).default(1.0) }).strict().optional(),
    grab: z.string().optional().describe("prop id to pick up (it stays in the hand)"),
    hand: Hand.optional().describe("hand for grab (default R; big props use both)"),
    drop: z.string().optional().describe("let go of a held prop (falls to the floor in front)"),
    put: z.object({ prop: z.string(), on: Place }).strict().optional().describe("put a held prop on a surface/place"),
    throw: z.object({ prop: z.string(), to: Place }).strict().optional(),
    give: z.object({ prop: z.string(), to: z.string() }).strict().optional().describe("hand a held prop to another actor"),
    gesture: z.string().optional().describe("timed motion layered on the pose (see CATALOG)"),
    dur: z.number().min(0.1).optional().describe("duration of gesture/move/set tween, seconds"),
    // --- props
    prop: z.string().optional().describe("prop this action applies to"),
    set: z.record(z.union([z.number(), z.string(), z.boolean()])).optional().describe("tween/switch prop state, e.g. {open: 1} or {time: \"18:00\"}"),
    move: Place.optional().describe("slide a prop to a place"),
    show: z.boolean().optional().describe("show/hide an actor or prop"),
  })
  .strict();

const ShotObj = z
  .object({
    type: z.enum(["wide", "full", "medium", "close", "xclose", "two", "ots", "insert", "top", "low", "pov", "fixed"]),
    on: z.string().optional().describe('subject(s): "boss" or "me,boss"'),
    angle: z.number().min(-180).max(180).optional().describe("degrees around the subject; 0 = in front, + = his left"),
    height: z.number().optional().describe("camera height offset, metres"),
    dist: z.number().min(0.3).max(4).optional().describe("distance multiplier"),
    fov: z.number().min(10).max(90).optional(),
    move: z.enum(["none", "push", "pull", "crash", "orbit", "shake", "drift", "rise"]).optional(),
    dutch: z.number().min(-40).max(40).optional().describe("camera roll, degrees"),
    pos: V3.optional().describe("fixed: camera position"),
    target: V3.optional().describe("fixed: look-at point"),
  })
  .strict();
/** "close:boss", "two:me,boss", "insert:clock+push", "wide" ... or the object form. */
export const ShotSpec = z.union([z.string().min(1), ShotObj]);
export type ShotObj = z.infer<typeof ShotObj>;

export const TextSpec = z
  .object({
    at: z.number().min(0).default(0),
    dur: z.number().min(0.2).optional().describe("default: until the beat ends"),
    kind: z.enum(["label", "sticker", "thought", "big", "banner", "notify", "chat"]),
    text: z.string().optional(),
    sub: z.string().optional(),
    icon: z.string().optional().describe("sticker icon (see CATALOG)"),
    on: z.string().optional().describe("actor/prop the label, sticker or thought bubble points at"),
    from: z.string().optional().describe("chat: sender name / notify: app name"),
    side: z.enum(["left", "right"]).optional().describe("chat bubble side"),
    color: z.string().optional(),
    pane: z.enum(["top", "bottom"]).optional().describe("split screen: which pane"),
    size: z.number().min(0.4).max(3).optional().describe("big: text scale (1 = 150 px)"),
    y: z.number().min(0).max(1).optional().describe("big: vertical centre, 0 = top of the safe area, 1 = bottom (default 0.42)"),
  })
  .strict();

export const SfxSpec = z.union([
  z.string().describe('"name" or "name@0.4" (seconds after the beat starts)'),
  z.object({ name: z.string(), at: z.number().min(0).default(0), gain: z.number().min(0).max(2).optional() }).strict(),
]);

export const BeatSpec = z
  .object({
    id: z.string().optional(),
    dur: z.number().min(0.3).max(15).optional().describe("seconds; default: fits the lines (+0.35s) or 1.6s"),
    speed: z.number().min(0).max(2).optional().describe("scene speed: 1 normal, 0.3 slow motion, 0 freeze frame"),
    shot: z.union([ShotSpec, z.tuple([ShotSpec, ShotSpec])]).optional().describe("camera (two shots = split screen top/bottom); default: keep the previous shot"),
    cut: z.enum(["cut", "whip", "flash", "fade", "zoom"]).optional().describe("transition into this beat"),
    say: z.union([LineSpec, z.array(LineSpec)]).optional(),
    do: z.array(ActionSpec).optional(),
    text: z.array(TextSpec).optional(),
    sfx: z.array(SfxSpec).optional(),
    music: z.enum(["stop", "resume", "hit", "drop", "tense"]).optional(),
    card: z
      .object({ text: z.string(), sub: z.string().optional(), style: z.enum(["time", "title", "black"]).default("time"), dur: z.number().optional() })
      .strict()
      .optional(),
    fx: z.array(z.enum(["flash", "shake", "freeze", "zoom-punch", "speedlines", "vignette", "gray", "spotlight"])).optional(),
  })
  .strict();

export const SetSpec = z
  .object({
    id: z.string().optional().describe("prefix for this set's marks/props when there is more than one set"),
    preset: z.string().describe("set preset (see CATALOG)"),
    at: V2.optional().describe("world offset [x, z] of the set"),
    time: z.enum(["day", "evening", "night"]).default("day"),
    wall: z.string().optional().describe("wall colour"),
    floor: z.string().optional().describe("floor colour"),
    without: z.array(z.string()).optional().describe("preset furniture to leave out"),
  })
  .strict();

export const ActorSpec = z
  .object({
    look: z.union([z.string(), z.record(z.any())]).describe("named look or {base, ...overrides}"),
    name: z.string().optional().describe("display name (captions/labels)"),
    voice: z.string().optional().describe("TTS voice: M1-M5, F1-F5"),
    speed: z.number().min(0.7).max(1.5).optional().describe("TTS speed for this actor"),
    color: z.string().optional().describe("caption colour for this speaker"),
    at: Place,
    facing: z.union([z.number(), Target]).optional().describe("degrees (0 = toward the default camera) or a target"),
    pose: z.string().optional(),
    face: z.string().optional(),
    sit: z.string().optional().describe("start seated on this seat prop"),
    hidden: z.boolean().optional().describe("start hidden (use show: true to bring in)"),
  })
  .strict();

export const PropSpec = z
  .object({
    type: z.string(),
    at: Place.optional().describe("position: mark, [x, z] on the floor or [x, y, z]"),
    on: z.string().optional().describe("stand on top of another prop (desk, table, counter...)"),
    offset: V3.optional().describe("nudge [x, y, z] relative to at/on"),
    rot: z.number().optional().describe("yaw in degrees (0 = front faces the camera)"),
    scale: z.number().min(0.1).max(5).optional(),
    held: z.string().optional().describe('starts in an actor\'s hand: "me" (right) or "me.L"'),
    state: z.record(z.union([z.number(), z.string(), z.boolean()])).optional(),
    color: z.string().optional(),
    text: z.string().optional().describe("printed label / screen text"),
    hidden: z.boolean().optional(),
  })
  .strict();

export const ReelSpec = z
  .object({
    $schema: z.string().optional(),
    id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, "kebab-case id"),
    title: z.string().min(1),
    hook: z
      .object({ text: z.string().min(1).describe("big hook title for the first seconds (use \\n for line breaks)"), sub: z.string().optional(), dur: z.number().min(0.8).max(6).default(2.6) })
      .strict()
      .optional(),
    post: z.object({ caption: z.string(), hashtags: z.array(z.string()).default([]) }).strict().optional(),
    set: z.union([SetSpec, z.array(SetSpec).min(1)]),
    cast: z.record(ActorSpec),
    props: z.record(PropSpec).default({}),
    narrator: z.object({ voice: z.string(), speed: z.number().min(0.7).max(1.5).optional(), name: z.string().optional() }).strict().optional(),
    music: z
      .object({
        style: z.string().describe("music style (see CATALOG)"),
        bpm: z.number().min(60).max(180).optional(),
        gain: z.number().min(0).max(2).optional(),
        seed: z.number().optional(),
      })
      .strict()
      .optional(),
    captions: z.object({ style: z.enum(["karaoke", "box", "plain"]).default("karaoke"), y: z.number().min(900).max(1500).optional() }).strict().default({}),
    split: z.object({ labels: z.tuple([z.string(), z.string()]).optional(), colors: z.tuple([z.string(), z.string()]).optional() }).strict().optional(),
    beats: z.array(BeatSpec).min(1),
    cover: z
      .object({
        beat: z.union([z.string(), z.number().int()]).optional(),
        at: z.number().min(0).default(0.5),
        title: z.string().optional(),
        place: z.enum(["top", "middle", "bottom"]).optional().describe("where the cover title sits, kept off the faces (default: top; middle on a split screen)"),
      })
      .strict()
      .optional(),
    end: z.enum(["hold", "loop", "black"]).default("hold").describe("how the reel ends"),
  })
  .strict();

export type ReelSpecT = z.infer<typeof ReelSpec>;
export type BeatSpecT = z.infer<typeof BeatSpec>;
export type ActionSpecT = z.infer<typeof ActionSpec>;
export type LineSpecT = z.infer<typeof LineSpec>;
export type TextSpecT = z.infer<typeof TextSpec>;
export type PropSpecT = z.infer<typeof PropSpec>;
export type ActorSpecT = z.infer<typeof ActorSpec>;
export type SetSpecT = z.infer<typeof SetSpec>;
export type TargetT = z.infer<typeof Target>;
export type PlaceT = z.infer<typeof Place>;
