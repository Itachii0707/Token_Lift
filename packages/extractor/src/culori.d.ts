declare module 'culori' {
  export interface ColorObject {
    mode: string;
    l?: number;
    c?: number;
    h?: number;
    a?: number;
    b?: number;
    r?: number;
    g?: number;
    alpha?: number;
  }

  export function parse(color: string): ColorObject | undefined;
  export function formatHex(color: ColorObject): string | undefined;
  export function formatHsl(color: ColorObject): string | undefined;
  export function converter(
    mode: 'oklch' | 'oklab' | 'rgb'
  ): (color: ColorObject) => ColorObject | undefined;
  export function differenceCiede2000(): (a: ColorObject | string, b: ColorObject | string) => number;
}
