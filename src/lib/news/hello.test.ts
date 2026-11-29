import { describe, expect, it } from "vitest";
import { openerShape, opensWithGreeting, weekHello } from "./hello";
import { badWeatherFirst, forecastNumbers } from "./validate";
import { homeAddress, pickButton, postalOnly } from "./template";

describe("weekHello", () => {
  it("a holiday week's greeting comes first", () => {
    expect(
      weekHello("2026-11-26", {
        occasion: "Thanksgiving",
        opener: "Happy Thanksgiving!",
      }),
    ).toEqual({ opener: "Happy Thanksgiving!", occasion: "Thanksgiving" });
  });

  it("then the Friday text's December and season lines, said on a Thursday", () => {
    expect(weekHello("2026-12-03", null).opener).toBe("Happy December!");
    expect(weekHello("2026-12-10", null).opener).toBe("Ho ho ho!");
    expect(weekHello("2027-03-25", null).opener).toBe(
      "Happy first weekend of spring!",
    );
    expect(weekHello("2027-09-23", null).opener).toBe(
      "Happy first weekend of fall!",
    );
  });

  it("every other week gets a rotation line, never about Friday or afternoon", () => {
    const lines = new Set<string>();
    for (
      let d = Date.UTC(2027, 0, 14);
      d < Date.UTC(2028, 0, 1);
      d += 7 * 864e5
    ) {
      const day = new Date(d).toISOString().slice(0, 10);
      const h = weekHello(day, null);
      expect(h.opener).toMatch(/[!.]$/);
      expect(h.opener).not.toMatch(/friday|afternoon/i);
      lines.add(h.opener);
    }
    expect(lines.size).toBeGreaterThanOrEqual(6);
    // Weeks next to each other never open alike.
    expect(weekHello("2027-02-04", null).opener).not.toBe(
      weekHello("2027-02-11", null).opener,
    );
  });
});

describe("opensWithGreeting", () => {
  it("takes any warm hello, or this week's suggested opener", () => {
    expect(opensWithGreeting("Good morning, Central Oregon! Saturday...")).toBe(
      true,
    );
    expect(opensWithGreeting("Happy Thanksgiving. Saturday...")).toBe(true);
    expect(opensWithGreeting("Ho ho ho! Snow on the slides.")).toBe(true);
    expect(
      opensWithGreeting(
        "The weekend's almost here! Sunday...",
        "The weekend's almost here!",
      ),
    ).toBe(true);
    expect(opensWithGreeting("The forecast calls for rain Friday.")).toBe(
      false,
    );
    expect(opensWithGreeting("Saturday is the dry day.")).toBe(false);
    for (const ok of [
      "Hope your Thanksgiving was slow and warm.",
      "I hope you had a great Thanksgiving.",
      "Good Thursday morning! Saturday...",
      "Good afternoon, friends.",
      "Howdy, Central Oregon.",
      "Season's greetings!",
      "Well, hello December!",
      '"Good morning!" Saturday...',
    ])
      expect(opensWithGreeting(ok), ok).toBe(true);
  });
});

describe("postalOnly", () => {
  it("drops the company name the footer already prints", () => {
    expect(
      postalOnly(
        "True Craft Ventures LLC, 3400 NE John Olsen Avenue, Suite 200",
      ),
    ).toBe("3400 NE John Olsen Avenue, Suite 200");
    expect(postalOnly("3400 NE John Olsen Avenue")).toBe(
      "3400 NE John Olsen Avenue",
    );
    expect(postalOnly(null)).toBeNull();
  });
});

describe("openerShape", () => {
  it("skips the hello and folds weekdays, so the same template shows", () => {
    expect(
      openerShape(
        "Happy December! Saturday is your park day: the forecast says 41.",
      ),
    ).toBe("DAY is your park");
    expect(
      openerShape("Good morning. Sunday is your park day, sunny and 43."),
    ).toBe("DAY is your park");
    expect(
      openerShape("Hi, friends. Happy Thursday. Sisters has a new playground."),
    ).toBe("sisters has a new");
  });
});

describe("Bend is home in addresses and buttons", () => {
  it("drops Bend's town, state and ZIP; other towns keep theirs", () => {
    expect(homeAddress("800 NE 6th St, Bend, OR 97701", "Bend")).toBe(
      "800 NE 6th St",
    );
    expect(homeAddress("Tower Theatre, Bend", "Bend")).toBe("Tower Theatre");
    expect(homeAddress("Bend", "Bend")).toBe("");
    expect(homeAddress("Bend, OR 97701", "Bend")).toBe("");
    expect(homeAddress("Drake Park, Bend, OR, 97701", "Bend")).toBe(
      "Drake Park",
    );
    expect(homeAddress("57100 Beaver Dr, Sunriver", "Sunriver")).toBe(
      "57100 Beaver Dr, Sunriver",
    );
    expect(homeAddress("Farewell Bend", "Bend")).toBe("Farewell Bend");
    expect(homeAddress("Tin Pan Alley, Downtown Bend", "Bend")).toBe(
      "Tin Pan Alley, Downtown Bend",
    );
    expect(homeAddress("Bend Factory Stores", "Bend")).toBe(
      "Bend Factory Stores",
    );
  });
  it("keeps the Featured park's button on one line", () => {
    expect(pickButton("Larkspur Park")).toBe("See Larkspur Park");
    expect(pickButton("American Legion Community Park")).toBe("See the park");
  });
});

describe("the preview and Bend rules' edges", () => {
  it("refuses bad weather first, not plans that sound like it", () => {
    expect(badWeatherFirst("Rain is forecast Friday and Sunday.")).toBe(true);
    expect(badWeatherFirst("More rain Friday, so Saturday's the day.")).toBe(
      true,
    );
    expect(badWeatherFirst("Cold, wet Saturday, so Sunday's the day.")).toBe(
      true,
    );
    for (const ok of [
      "Ice skating Friday, a dry park day Saturday.",
      "Ice rink Friday, Sisters Saturday.",
      "Wind down the week with The Nutcracker.",
      "Saturday is wet, Sunday is the park day.",
      "Cold Springs Park reopens Saturday.",
      "Free ice skating Friday, then a dry Saturday park.",
      "Friday ice skating, Saturday at the park.",
      "Indoor ice rink Friday.",
      "Visit Cold Springs Park Saturday.",
      "Smoke Jumper museum Friday.",
      "Train rides Friday, a park Saturday.",
    ])
      expect(badWeatherFirst(ok), ok).toBe(false);
  });
  it("hears the docs' own forecast style", () => {
    expect(forecastNumbers("partly sunny and 49, with rain")).toEqual(["49"]);
    expect(forecastNumbers("an 88% chance and a high of 53")).toEqual([
      "88",
      "53",
    ]);
    expect(forecastNumbers("dry and 10 minutes away")).toEqual([]);
    expect(forecastNumbers("50% off skate rental")).toEqual([]);
  });
});
