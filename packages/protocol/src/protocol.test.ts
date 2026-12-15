import { describe, expect, it } from 'vitest';
import {
  cleanName,
  createRoomBodySchema,
  MAX_MESSAGE_BYTES,
  parseClientMessage,
  roomCodeSchema,
} from './index';

describe('parseClientMessage', () => {
  it('accepts well-formed messages', () => {
    expect(parseClientMessage('{"type":"join","name":"  Ana  "}')).toEqual({
      type: 'join',
      name: 'Ana',
    });
    expect(
      parseClientMessage(
        '{"type":"action","action":{"type":"play_card","cardId":"tigress","tigressAs":"pirate"}}',
      ),
    ).toMatchObject({ type: 'action' });
    expect(parseClientMessage('{"type":"start"}')).toEqual({ type: 'start' });
  });

  it('rejects junk, wrong types and oversized frames', () => {
    expect(parseClientMessage('not json')).toBeNull();
    expect(parseClientMessage('{"type":"fly"}')).toBeNull();
    expect(parseClientMessage('{"type":"join","name":"A"}')).toBeNull();
    expect(parseClientMessage('{"type":"join","seatToken":"zz"}')).toBeNull();
    expect(parseClientMessage('{"type":"action","action":{"type":"bid","amount":-1}}')).toBeNull();
    expect(parseClientMessage('{"type":"action","action":{"type":"bid","amount":1.5}}')).toBeNull();
    expect(
      parseClientMessage(`{"type":"join","name":"${'a'.repeat(MAX_MESSAGE_BYTES)}"}`),
    ).toBeNull();
  });

  it('validates the lobby configuration', () => {
    const ok = '{"type":"configure","config":{"bidTimer":60,"bots":3,"modules":["loot"]}}';
    expect(parseClientMessage(ok)).toMatchObject({ type: 'configure' });
    expect(parseClientMessage('{"type":"configure","config":{"bidTimer":45}}')).toBeNull();
    expect(parseClientMessage('{"type":"configure","config":{"bots":8}}')).toBeNull();
    expect(
      parseClientMessage('{"type":"configure","config":{"modules":["pirate_powers"]}}'),
    ).not.toBeNull();
    expect(parseClientMessage('{"type":"configure","config":{"modules":["fly"]}}')).toBeNull();
    expect(
      parseClientMessage('{"type":"action","action":{"type":"use_power","delta":2}}'),
    ).toBeNull();
    expect(
      parseClientMessage('{"type":"action","action":{"type":"use_power","discard":["a","b"]}}'),
    ).not.toBeNull();
  });
});

describe('names and codes', () => {
  it('cleans control characters and angle brackets', () => {
    expect(cleanName(' <b>Ana</b>\n  Luz ')).toBe('bAna/b Luz');
    expect(createRoomBodySchema.safeParse({ name: '<>' }).success).toBe(false);
    expect(createRoomBodySchema.safeParse({ name: 'Dani' }).success).toBe(true);
  });

  it('normalizes room codes and rejects ambiguous characters', () => {
    expect(roomCodeSchema.parse(' k7mq4x ')).toBe('K7MQ4X');
    expect(roomCodeSchema.safeParse('K0MQ4X').success).toBe(false);
    expect(roomCodeSchema.safeParse('K7MQ4').success).toBe(false);
  });
});

describe('cleanName and invisible characters', () => {
  it('removes zero-width, bidi and blank filler characters', () => {
    expect(cleanName('A\u200Bna')).toBe('Ana');
    expect(cleanName('\u202EAna\u202C')).toBe('Ana');
    expect(cleanName('\uFEFFAna\u2060')).toBe('Ana');
    expect(cleanName('Ana\u3164\u3164')).toBe('Ana');
    expect(cleanName('An\u00ADa')).toBe('Ana');
  });

  it('rejects names that are only invisible characters', () => {
    expect(createRoomBodySchema.safeParse({ name: '\u200B\u200B\u200B' }).success).toBe(false);
    expect(createRoomBodySchema.safeParse({ name: '\u3164\u3164' }).success).toBe(false);
    expect(createRoomBodySchema.safeParse({ name: 'A\u2800' }).success).toBe(false);
  });

  it('keeps accents and trims stacked combining marks', () => {
    expect(cleanName('José Ñúñez')).toBe('José Ñúñez');
    // NFC first folds "a" + U+0301 into "á"; then at most two extra marks stay.
    expect(cleanName('Ana\u0301\u0301\u0301\u0301')).toBe('An\u00E1\u0301\u0301');
  });
});
