/*
 * Seed data for the app. Scores you type into the app are saved in the
 * browser (localStorage) and layered on top of this file. To make a score
 * permanent for every device, add it here and commit.
 *
 * Scores come from Callan_Gymnastics_Scores_XB.xlsx.
 * The 2026–27 schedule comes from the team's "Girls Team - Level 1/2/XB" page.
 */
window.GYM_DATA = {
  athlete: "Callan",
  level: "Excel Bronze",

  // Callan's gym. Meets held at any of `homeLocations` are marked "Home gym".
  team: {
    name: "ASI Gymnastics The Woodlands",
    url: "https://asigymnastics.com/asi-gymnastics-the-woodlands/",
    address: "4000 FM 1488 Conroe, TX 77384",
    homeLocations: ["ASI The Woodlands"]
  },

  // Order matches the scoresheet columns.
  events: [
    { key: "beam", label: "Beam" },
    { key: "floor", label: "Floor" },
    { key: "vault", label: "Vault" },
    { key: "bars", label: "Bars" }
  ],

  // Base rule: two all-around scores of 36 or higher in a season.
  // A season can add an alternative path with `altGoal` (see 2026–27 below).
  goal: { score: 36, count: 2, nextLevel: "Excel Silver or Level 2" },

  seasons: [
    {
      id: "2025-26",
      label: "2025–26",
      short: "Last year",
      goalNote: "The rule we were told for 2025–26.",
      meets: [
        {
          id: "2526-brenham",
          name: "Brenham",
          location: "Brenham",
          scores: { beam: 8.725, floor: 7.55, vault: 7.35, bars: 6.6 }
        },
        {
          id: "2526-woodlands",
          name: "Woodlands",
          location: "ASI The Woodlands",
          address: "4000 FM 1488 Conroe, TX 77384",
          scores: { beam: 9.175, floor: 7.8, vault: 7.4, bars: 8.85 }
        },
        {
          id: "2526-spring",
          name: "Spring",
          location: "Spring",
          scores: { beam: 8.4, floor: 9, vault: 7.3, bars: 8.675 }
        }
      ]
    },
    {
      id: "2026-27",
      label: "2026–27",
      short: "This year",
      // Team handbook: a 35+ all-around average across the season's meets
      // means only one 36+ score is needed.
      altGoal: { count: 1, average: 35, source: "Team handbook" },
      meets: [
        {
          id: "2627-preseason-plano",
          name: "Pre-Season Ranking Meet",
          location: "ASI Plano West",
          address: "4051 Rosemeade Pkwy. Dallas, TX 75287",
          affiliation: "PRE-SEASON",
          countsTowardGoal: false, // pre-season meets don't count toward moving up
          start: "2026-12-04",
          end: "2026-12-06",
          scores: { beam: 9, floor: 8.4, vault: 8.45, bars: 9 }
        },
        {
          id: "2627-winter-games",
          name: "Winter Games",
          location: "Velocity Gymnastics",
          address: "1329 Farmers Rd. Brenham, TX 77833",
          affiliation: "TAAF",
          start: "2027-01-09",
          end: "2027-01-10"
        },
        {
          id: "2627-paradise-classic",
          name: "Paradise Classic",
          location: "ASI The Woodlands",
          address: "4000 FM 1488 Conroe, TX 77384",
          affiliation: "TAAF",
          start: "2027-01-23",
          end: "2027-01-24"
        },
        {
          id: "2627-spring-fling",
          name: "Spring Fling",
          location: "ASI Plano West",
          address: "4051 Rosemeade Pkwy. Dallas, TX 75287",
          affiliation: "TGGA",
          start: "2027-03-06",
          end: "2027-03-07"
        },
        {
          id: "2627-showcase",
          name: "Showcase Gymnastics",
          location: "Showcase Gymnastics",
          address: "4963 Louetta Rd. Spring, TX 77379",
          affiliation: "TAAF",
          start: "2027-04-03",
          end: "2027-04-04"
        },
        {
          id: "2627-tgga-state",
          name: "TGGA State Championships",
          location: "ASI Arlington",
          address: "1201 W. Nathan Lowe Rd. Arlington, TX 76017",
          affiliation: "TGGA",
          start: "2027-04-10",
          end: "2027-04-11"
        }
      ]
    }
  ]
};
