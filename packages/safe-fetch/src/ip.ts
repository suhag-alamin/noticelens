import { isIP } from 'node:net';

const IPV6_BYTES = 16;
const IPV4_MAPPED_MARKER = 0xff;

function isPrivateIpv4Octets([a = 0, b = 0, c = 0]: readonly number[]): boolean {
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  return a === 203 && b === 0 && c === 113;
}

function expandGroups(part: string): number[] | null {
  if (part === '') return [];
  const groups: number[] = [];
  for (const group of part.split(':')) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) return null;
    groups.push(Number.parseInt(group, 16));
  }
  return groups;
}

function parseIpv6(address: string): number[] | null {
  let text = address.split('%')[0] ?? '';
  const tail = text.slice(text.lastIndexOf(':') + 1);
  if (tail.includes('.')) {
    const octets = tail.split('.').map(Number);
    const high = ((octets[0] ?? 0) << 8) | (octets[1] ?? 0);
    const low = ((octets[2] ?? 0) << 8) | (octets[3] ?? 0);
    text = `${text.slice(0, text.lastIndexOf(':') + 1)}${high.toString(16)}:${low.toString(16)}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const head = expandGroups(halves[0] ?? '');
  const rest = halves.length === 2 ? expandGroups(halves[1] ?? '') : [];
  if (!head || !rest) return null;
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const groups = [...head, ...Array<number>(halves.length === 2 ? missing : 0).fill(0), ...rest];
  return groups.flatMap((group) => [group >> 8, group & 0xff]);
}

function isPrivateIpv6(bytes: readonly number[]): boolean {
  if (bytes.length !== IPV6_BYTES) return true;
  const leadingZeroBytes = bytes.slice(0, 10).every((byte) => byte === 0);
  const isMapped =
    leadingZeroBytes && bytes[10] === IPV4_MAPPED_MARKER && bytes[11] === IPV4_MAPPED_MARKER;
  if (isMapped) return isPrivateIpv4Octets(bytes.slice(12));
  if (leadingZeroBytes && bytes[10] === 0 && bytes[11] === 0) return true;
  const isNat64 = bytes[0] === 0x00 && bytes[1] === 0x64 && bytes[2] === 0xff && bytes[3] === 0x9b;
  if (isNat64 && bytes.slice(4, 12).every((byte) => byte === 0))
    return isPrivateIpv4Octets(bytes.slice(12));
  if (bytes[0] === 0x20 && bytes[1] === 0x02) return isPrivateIpv4Octets(bytes.slice(2, 6));
  if (bytes[0] === 0x20 && bytes[1] === 0x01 && bytes[2] === 0x0d && bytes[3] === 0xb8) return true;
  const first = bytes[0] ?? 0;
  return (
    (first & 0xfe) === 0xfc ||
    (first === 0xfe && ((bytes[1] ?? 0) & 0xc0) === 0x80) ||
    first === 0xff
  );
}

export function isPrivateAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return isPrivateIpv4Octets(address.split('.').map(Number));
  if (version === 6) {
    const bytes = parseIpv6(address);
    return bytes === null ? true : isPrivateIpv6(bytes);
  }
  return true;
}
