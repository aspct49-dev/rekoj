/*
 * Points Store items and raffles.
 *
 * These are the starting store items and raffles: the server copies them
 * into the database the first time it runs, and from then on they are
 * managed in the admin panel (/admin). The page also falls back to them if
 * the API can't be reached.
 *
 * Store item
 *   name   shown under the picture
 *   cost   price in Rekoj points
 *   tier   "gold" | "red" | "purple" | "blue" — sets the card's border,
 *          backdrop and button colour
 *   image  "xbox" | "af1" | "keyboard" | "bonusbuy" (see STORE_IMAGES)
 *
 * Raffle
 *   game     first title line;  prize  second title line
 *   value    prize value in USD, used by "Reward: Ascending / Descending"
 *   winners, entries   numbers shown on the card
 *   thumb    "wanted" | "gates" | "sweet-bonanza" (see RAFFLE_THUMBS)
 *   endsAt   ISO date, UTC (active raffles: drives the countdown)
 *   endedAt  ISO date, UTC (past raffles: "Ended Sep 29th")
 */
(function (root) {
  var STORE_IMAGES = {
    xbox: "/assets/store/item-xbox.webp",
    af1: "/assets/store/item-af1.webp",
    keyboard: "/assets/store/item-keyboard.webp",
    bonusbuy: "/assets/store/item-bonusbuy.webp",
  };

  var RAFFLE_THUMBS = {
    wanted: "/assets/raffles/thumb-wanted.webp",
    gates: "/assets/raffles/thumb-gates.webp",
    "sweet-bonanza": "/assets/raffles/thumb-sweet-bonanza.webp",
  };

  function repeat(item, n) {
    var out = [];
    for (var i = 0; i < n; i++) out.push(item);
    return out;
  }

  var xbox = { name: "Xbox One Console", cost: 500000, tier: "gold", image: "xbox" };
  var af1 = { name: "Air Force 1 Low", cost: 250000, tier: "red", image: "af1" };
  var keyboard = { name: "Steelseries Apex 3", cost: 75000, tier: "purple", image: "keyboard" };
  var bonusBuy = { name: "Wanted $40 Bonus Buy", cost: 25000, tier: "blue", image: "bonusbuy" };

  var wanted = {
    game: "Wanted Dead or Wild", prize: "$100 Bonus Buy", value: 100,
    winners: 5, entries: 321, thumb: "wanted", endsAt: "2026-10-20T08:00:00Z",
  };
  var gates = {
    game: "Gates of Olympus 1000", prize: "$80 Bonus Buy", value: 80,
    winners: 5, entries: 321, thumb: "gates", endsAt: "2026-10-20T08:00:00Z",
  };
  var sweet = {
    game: "Sweet Bonanza 1000", prize: "$250 Bonus Buy", value: 250,
    winners: 1, entries: 242, thumb: "sweet-bonanza", endedAt: "2026-09-29T20:00:00Z",
  };

  root.REKOJ_CONTENT = {
    // false: /points-store shows "Coming soon" and the server refuses purchases.
    // Set to true to open the store (items are managed in admin → Store).
    storeOpen: false,

    // How viewers earn Rekoj points (100 points = $1).
    //   watch: set up in BotRix (the site only shows these numbers; keep them in sync).
    //   wager: credited by the site for approved casino links, per calendar month (UTC),
    //          counting from the day the link was approved. Remove a casino to stop it.
    earn: {
      pointsPerDollar: 100,
      startsOn: "2026-10-17", // wager before this day (UTC) never earns points
      watch: { everyMinutes: 5, points: 1, subPoints: 2 }, // no monthly cap (BotRix can't cap)
      wager: {
        razed: { per: 10000, points: 250 },
      },
    },

    // The Christmas calendar (/xmas): one prize a day, drawn among that day's
    // tickets. A day runs midnight to midnight CET (server/xmas.js splits
    // Razed's whole UTC days at midnight). Tickets start again every day:
    //   wager  1 ticket per `perTicket` dollars wagered on Razed that day by a
    //          player with an approved Razed link, at most `dailyCap` a day
    //   box    one free gift box a day (after following on Kick and X):
    //          1 to 5 tickets, boxOdds[i] = chance in % of i+1 tickets
    // The server keeps each day's prize editable in admin → Xmas; these are
    // the starting values. `image` is the prize's picture (a transparent
    // WebP in assets/xmas/prizes/); days without one show the gift box.
    xmas: {
      title: "RekoJ's $4,000 Christmas Calendar",
      casino: "razed",
      perTicket: 100,
      dailyCap: 100,
      boxOdds: [40, 30, 17, 9, 4],
      winners: 1,
      follow: { kick: "https://kick.com/rekoj", x: "https://x.com/rekojeu" },
      days: [
        { day: "2026-12-01", prize: "Apple AirPods Pro 3", value: 150, image: "/assets/xmas/prizes/airpods.webp" },
        { day: "2026-12-02", prize: "Steam", value: 50, image: "/assets/xmas/prizes/steam.webp" },
        { day: "2026-12-03", prize: "Lump of Coal", value: 0, image: "/assets/xmas/prizes/coal.webp" },
        { day: "2026-12-04", prize: "Pokémon Elite Trainer Box", value: 60, image: "/assets/xmas/prizes/pokemon-etb.webp" },
        { day: "2026-12-05", prize: "Cash Giveaway", value: 200, image: "/assets/xmas/prizes/cash.webp" },
        { day: "2026-12-06", prize: "Keychron K2 HE Gaming Keyboard", value: 130, image: "/assets/xmas/prizes/keychron.webp" },
        { day: "2026-12-07", prize: "Amazon", value: 50, image: "/assets/xmas/prizes/amazon.webp" },
        { day: "2026-12-08", prize: "LEGO Bonsai Tree", value: 50, image: "/assets/xmas/prizes/lego-bonsai.webp" },
        { day: "2026-12-09", prize: "Xbox", value: 50, image: "/assets/xmas/prizes/xbox.webp" },
        { day: "2026-12-10", prize: "Logitech Gaming Mouse + Mouse Mat", value: 100, image: "/assets/xmas/prizes/logitech-mouse.webp" },
        { day: "2026-12-11", prize: "PS5 DualSense Controller", value: 80, image: "/assets/xmas/prizes/dualsense.webp" },
        { day: "2026-12-12", prize: "Cash Giveaway", value: 300, image: "/assets/xmas/prizes/cash.webp" },
        { day: "2026-12-13", prize: "Alienware 27\" QD-OLED Gaming Monitor", value: 280, image: "/assets/xmas/prizes/alienware.webp" },
        { day: "2026-12-14", prize: "Uber / Uber Eats", value: 50, image: "/assets/xmas/prizes/uber-eats.webp" },
        { day: "2026-12-15", prize: "Fujifilm Instax Mini 12 Camera Bundle", value: 80, image: "/assets/xmas/prizes/instax.webp" },
        { day: "2026-12-16", prize: "Lump of Coal", value: 0, image: "/assets/xmas/prizes/coal.webp" },
        { day: "2026-12-17", prize: "Beats Solo 4 Headphones", value: 100, image: "/assets/xmas/prizes/beats.webp" },
        { day: "2026-12-18", prize: "Razed Merch Bundle", value: 100, image: "/assets/xmas/prizes/merch.webp" },
        { day: "2026-12-19", prize: "Cash Giveaway", value: 400, image: "/assets/xmas/prizes/cash.webp" },
        { day: "2026-12-20", prize: "Corsair TC100 Gaming Chair", value: 200, image: "/assets/xmas/prizes/corsair-chair.webp" },
        { day: "2026-12-21", prize: "Sports Tickets of Your Choice", value: 350, image: "/assets/xmas/prizes/tickets.webp" },
        { day: "2026-12-22", prize: "Nike Air Force 1 Sneakers", value: 120, image: "/assets/xmas/prizes/air-force-1.webp" },
        { day: "2026-12-23", prize: "Cash Giveaway", value: 500, image: "/assets/xmas/prizes/cash.webp" },
        { day: "2026-12-24", prize: "PlayStation 5 Slim Digital Edition", value: 600, image: "/assets/xmas/prizes/ps5.webp" },
      ],
    },

    storeImages: STORE_IMAGES,
    raffleThumbs: RAFFLE_THUMBS,

    store: [].concat(repeat(xbox, 5), repeat(af1, 5), repeat(keyboard, 5), repeat(bonusBuy, 5)),

    raffles: {
      active: [wanted, gates, wanted, wanted, wanted, wanted, wanted, wanted, wanted],
      past: [sweet, sweet, sweet],
    },
  };
})(typeof window !== "undefined" ? window : (typeof module !== "undefined" ? (module.exports = {}) : this));
