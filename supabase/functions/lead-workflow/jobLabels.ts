// Copy of submit-lead/leadPrefs.ts JOB_LABEL. Bolt deploys each function folder on its own,
// so this file cannot import the other one. scripts/acceptance-checks.ts compares the two.

export const JOB_LABEL: Record<string, string> = {
  patio: "Patio",
  pathway: "Pathway",
  firepit: "Fire pit",
  retaining_wall: "Retaining wall",
  stone_steps: "Stone steps",
  garden_beds: "Garden beds",
  outdoor_kitchen: "Outdoor kitchen",
  fireplace: "Outdoor fireplace",
  indoor_fireplace: "Fireplace reface",
  indoor_hearth: "Hearth",
  house_veneer: "House stone veneer",
  pergola: "Pergola",
  gazebo: "Gazebo",
  privacy_screen: "Privacy screen",
  timber_steps: "Timber steps",
  timber_bench: "Timber bench",
  timber_mantel: "Timber mantel",
  timber_shelves: "Floating shelves",
  timber_nooks: "Built-in nooks",
  deck: "Deck",
  portico: "Portico",
};

export function labelForJob(job: string): string {
  return JOB_LABEL[job] ?? job;
}
