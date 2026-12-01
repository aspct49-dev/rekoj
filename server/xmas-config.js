/*
 * The Christmas calendar's settings and prizes. Kept on the server, not in
 * content.js (which every visitor downloads), so the days to come stay a
 * surprise: the calendar's API only shows a prize once its day has started.
 * The prize pictures have names nobody can guess for the same reason.
 *
 * One prize a day (/xmas), drawn among that day's tickets. A day runs
 * midnight to midnight CET, and tickets start again every day:
 *   wager  everyone under the code: 1 ticket per `perTicket` dollars wagered
 *          on Razed that day, at most `dailyCap` a day (nothing to sign up for)
 *   box    an optional free gift box a day (Kick login, Razed link, follows):
 *          1 to 5 tickets, boxOdds[i] = chance in % of i+1 tickets
 * The server keeps each day's prize editable in admin → Xmas; these are
 * the starting values. `image` is the prize's picture (a transparent
 * WebP in assets/xmas/prizes/); days without one show the gift box.
 */
module.exports = {
    title: "RekoJ's $4,000 Christmas Calendar",
    casino: "razed",
    perTicket: 100,
    dailyCap: 100,
    boxOdds: [40, 30, 17, 9, 4],
    winners: 1,
    follow: { kick: "https://kick.com/rekoj", x: "https://x.com/rekojeu" },
    days: [
      { day: "2026-12-01", prize: "Apple AirPods Pro 3", value: 150, image: "/assets/xmas/prizes/d71074ffd7a17e.webp" },
      { day: "2026-12-02", prize: "Steam", value: 50, image: "/assets/xmas/prizes/874257c054d9b5.webp" },
      { day: "2026-12-03", prize: "Lump of Coal", value: 0, image: "/assets/xmas/prizes/2bc5d8b7f386f7.webp" },
      { day: "2026-12-04", prize: "Pokémon Elite Trainer Box", value: 60, image: "/assets/xmas/prizes/7fd1f388089be7.webp" },
      { day: "2026-12-05", prize: "Cash Giveaway", value: 200, image: "/assets/xmas/prizes/e81a68330dc991.webp" },
      { day: "2026-12-06", prize: "Keychron K2 HE Gaming Keyboard", value: 130, image: "/assets/xmas/prizes/6695a3709e1cc9.webp" },
      { day: "2026-12-07", prize: "Amazon", value: 50, image: "/assets/xmas/prizes/3b967eb1e1b02f.webp" },
      { day: "2026-12-08", prize: "LEGO Bonsai Tree", value: 50, image: "/assets/xmas/prizes/0871cf13809993.webp" },
      { day: "2026-12-09", prize: "Xbox", value: 50, image: "/assets/xmas/prizes/aa521aa99f3654.webp" },
      { day: "2026-12-10", prize: "Logitech Gaming Mouse + Mouse Mat", value: 100, image: "/assets/xmas/prizes/f31be651852dbc.webp" },
      { day: "2026-12-11", prize: "PS5 DualSense Controller", value: 80, image: "/assets/xmas/prizes/97fe7afb58a092.webp" },
      { day: "2026-12-12", prize: "Cash Giveaway", value: 300, image: "/assets/xmas/prizes/e81a68330dc991.webp" },
      { day: "2026-12-13", prize: "Alienware 27\" QD-OLED Gaming Monitor", value: 280, image: "/assets/xmas/prizes/208c6f2b89a21d.webp" },
      { day: "2026-12-14", prize: "Uber / Uber Eats", value: 50, image: "/assets/xmas/prizes/b4c0a359926bb6.webp" },
      { day: "2026-12-15", prize: "Fujifilm Instax Mini 12 Camera Bundle", value: 80, image: "/assets/xmas/prizes/cdf42d7d229af1.webp" },
      { day: "2026-12-16", prize: "Lump of Coal", value: 0, image: "/assets/xmas/prizes/2bc5d8b7f386f7.webp" },
      { day: "2026-12-17", prize: "Beats Solo 4 Headphones", value: 100, image: "/assets/xmas/prizes/25c212ae53b752.webp" },
      { day: "2026-12-18", prize: "Razed Merch Bundle", value: 100, image: "/assets/xmas/prizes/c4d31eeb7b3cea.webp" },
      { day: "2026-12-19", prize: "Cash Giveaway", value: 400, image: "/assets/xmas/prizes/e81a68330dc991.webp" },
      { day: "2026-12-20", prize: "Corsair TC100 Gaming Chair", value: 200, image: "/assets/xmas/prizes/124beb17ec2d96.webp" },
      { day: "2026-12-21", prize: "Sports Tickets of Your Choice", value: 350, image: "/assets/xmas/prizes/35098a5ae24237.webp" },
      { day: "2026-12-22", prize: "Nike Air Force 1 Sneakers", value: 120, image: "/assets/xmas/prizes/49450d79e43f30.webp" },
      { day: "2026-12-23", prize: "Cash Giveaway", value: 500, image: "/assets/xmas/prizes/e81a68330dc991.webp" },
      { day: "2026-12-24", prize: "PlayStation 5 Slim Digital Edition", value: 600, image: "/assets/xmas/prizes/204af81e61e2a6.webp" },
    ],
  };
