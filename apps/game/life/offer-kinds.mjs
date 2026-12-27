// What a player can hand over, and how each thing behaves once it is let go.
// Lengths are rig units (16 cm). `size` is the half thickness that touches the
// ground or a wall, `middle` the height of its centre when it lies flat,
// `bounce` the share of speed kept across an impact, `grip` what an impact
// takes from the travel, `drag` the rolling loss per second, `hold` the
// steepest slope on which it stays put, `drop` how high the hand lets go and
// `nest` how far the grass gives way around it.
// Fruit from the tree is not listed. The season owns it from twig to bite.
const base = {
  size: 0.1,
  middle: 0.1,
  nest: 1.06,
  bounce: 0.2,
  grip: 0.5,
  drag: 5,
  hold: 0.5,
  drop: 0.78,
  floats: true,
  food: false,
  ball: false,
  toss: false,
  nudge: false,
  round: false,
  cap: 3,
  life: 150
}
// Can be tossed, rolls on its rim and gives way to a passing paw.
const rolling = { toss: true, nudge: true, round: true }
export const offerSpecs = {
  鱼干: {
    ...base,
    size: 0.09,
    middle: 0.09,
    nest: 1.2,
    bounce: 0.17,
    grip: 0.62,
    drag: 9,
    hold: 0.9,
    food: true,
    toss: true,
    cap: 4,
    life: 210
  },
  纸团: { ...base, ...rolling, size: 0.2, middle: 0.2, bounce: 0.3, grip: 0.4, drag: 4.8, hold: 0.27 },
  响豆: { ...base, ...rolling, size: 0.16, middle: 0.15, bounce: 0.34, grip: 0.36, drag: 4.4, hold: 0.24 },
  铜钱: {
    ...base,
    size: 0.03,
    middle: 0.05,
    nest: 1.05,
    bounce: 0.4,
    grip: 0.55,
    drag: 7,
    hold: 0.62,
    floats: false,
    toss: true
  },
  传球: {
    ...base,
    ...rolling,
    size: 0.209,
    middle: 0.209,
    bounce: 0.46,
    grip: 0.42,
    drag: 3.5,
    hold: 0.17,
    ball: true,
    cap: 1,
    life: 240
  }
}
offerSpecs.衔回 = { ...offerSpecs.传球 }
export const offerKinds = Object.keys(offerSpecs)
export const offerNames = {
  鱼干: '小鱼干',
  纸团: '纸团',
  响豆: '响豆',
  铜钱: '铜钱',
  传球: '传接球',
  衔回: '衔回球'
}
// A fish is eaten in five bites from the head on. This is where it ends then,
// along its length, for the model, its shade and the mouth alike.
export const bites = 5
export const biteEdge = left => -0.4 + (0.885 * Math.max(1, Math.ceil(left * bites - 1e-6))) / bites
// The oldest one makes room when either limit is reached.
export const maxOffers = 9
