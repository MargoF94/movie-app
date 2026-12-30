import { describe, expect, it } from 'vitest';
import { countText, countWords, isShow, kindWord, ofKind, progressText, progressWords, sizeText, yearsText } from '../src/lib/shows';
import { movie, viewing } from './helpers';

const show = (fields = {}) => movie('s', { kind: 'show', title: 'Lantern Street', ...fields });

describe('TV shows', () => {
  it('are movie records of the kind show', () => {
    expect(isShow(show())).toBe(true);
    expect(isShow(movie('m'))).toBe(false);
    expect(isShow(undefined)).toBe(false);
    expect([kindWord(show()), kindWord(movie('m'))]).toEqual(['TV show', 'movie']);
  });

  it('are picked out by the Library’s Movies and TV shows choices', () => {
    const list = [movie('m'), show()];
    expect(list.filter((m) => ofKind(m, 'show')).map((m) => m.id)).toEqual(['s']);
    expect(list.filter((m) => ofKind(m, 'movie')).map((m) => m.id)).toEqual(['m']);
    expect(list.filter((m) => ofKind(m, undefined))).toHaveLength(2);
  });

  it('give their years: ended, still running, or a single year', () => {
    expect(yearsText(show({ year: 2019, endYear: 2023 }))).toBe('2019–2023');
    expect(yearsText(show({ year: 2021 }))).toBe('2021–');
    expect(yearsText(show({ year: 2021, endYear: 2021 }))).toBe('2021');
    expect(yearsText(show({}))).toBe('');
    // A movie is only ever its year, whatever else it has.
    expect(yearsText(movie('m', { year: 1997, endYear: 2001 }))).toBe('1997');
  });

  it('give their size in seasons and episodes, when known', () => {
    expect(sizeText({ seasonCount: 3, episodeCount: 30 })).toBe('3 seasons, 30 episodes');
    expect(sizeText({ seasonCount: 1 })).toBe('1 season');
    expect(sizeText({ episodeCount: 12 })).toBe('12 episodes');
    expect(sizeText({})).toBe('');
    // TVmaze's counts, when the show has them, are the more recent.
    const seasons = [{ number: 1, episodes: 10 }, { number: 2, episodes: 8 }, { number: 3, episodes: 0 }];
    expect(sizeText({ seasonCount: 1, episodeCount: 10, seasons })).toBe('2 seasons, 18 episodes');
  });
});

describe('how far I got', () => {
  it('is a season and episode for a show', () => {
    expect(progressWords({ season: 2, episode: 5 }, true)).toBe('season 2, episode 5');
    expect(progressWords({ season: 2 }, true)).toBe('season 2');
    expect(progressWords({ episode: 7 }, true)).toBe('episode 7');
    expect(progressWords({}, true)).toBeUndefined();
    // Minutes mean nothing for a whole show.
    expect(progressWords({ minutes: 40 }, true)).toBeUndefined();
  });

  it('is minutes for a movie, with its runtime when asked', () => {
    expect(progressWords({ minutes: 40 }, false)).toBe('40 min');
    expect(progressWords({ minutes: 40 }, false, 95)).toBe('40 of 95 min');
    expect(progressWords({ minutes: 0 }, false)).toBe('0 min');
    expect(progressWords({ season: 2 }, false)).toBeUndefined();
  });

  it('is read from a viewing', () => {
    const v = viewing('v', 's', { outcome: 'watching', stoppedAtSeason: 2, stoppedAtEpisode: 5 });
    expect(progressText(v, show())).toBe('season 2, episode 5');
    const m = movie('m', { runtimeMinutes: 95 });
    const stopped = viewing('w', 'm', { outcome: 'stopped', stoppedAtMinutes: 40 });
    expect(progressText(stopped, m)).toBe('40 min');
    expect(progressText(stopped, m, true)).toBe('40 of 95 min');
  });
});

describe('counting movies and shows', () => {
  it('names each kind there is', () => {
    expect(countText([movie('a'), movie('b')])).toBe('2 movies');
    expect(countText([show()])).toBe('1 TV show');
    expect(countText([movie('a'), show(), show()])).toBe('1 movie, 2 TV shows');
    expect(countText([])).toBe('0 movies');
    expect(countText([], 'show')).toBe('0 TV shows');
  });

  it('names each kind from how many there are', () => {
    expect(countWords(2, 1)).toBe('2 movies, 1 TV show');
    expect(countWords(0, 3)).toBe('3 TV shows');
    expect(countWords(1, 0)).toBe('1 movie');
    expect(countWords(0, 0)).toBe('0 movies');
  });
});
