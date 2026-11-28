export const BMD_EXT = '.bmd';
export const MP3_EXT = '.mp3';
export const WAV_EXT = '.wav';
export const OGG_EXT = '.ogg';
export const OZJ_EXT = '.ozj';
export const JPG_EXT = '.jpg';
export const OZT_EXT = '.ozt';
export const TGA_EXT = '.tga';

export const PROJECT_ROOT = __dirname + `/../`;
// thegame: MU_DATA aponta para outra pasta Data (ex.: ../Data, fora do Git).
export const DATA_FOLDER = process.env.MU_DATA ?? PROJECT_ROOT + `Data/`;
// thegame: MU_OUT grava em outra pasta (ex.: temporária, para não sobrescrever o que está no Git).
export const OUTPUT_FOLDER = process.env.MU_OUT ?? PROJECT_ROOT + `public/game-assets/`;
