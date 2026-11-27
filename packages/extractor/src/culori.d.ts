declare module 'culori' {
  export interface ColorObject {
    mode: string;
    l?: number;
    c?: number;
    h?: number;
    alpha?: number;
  }

  export function parse(color: string): ColorObject | undefined;
  export function formatHex(color: ColorObject): string | undefined;
  export function formatHsl(color: ColorObject): string | undefined;
  export function converter(mode: 'oklch'): (color: ColorObject) => ColorObject | undefined;
}
