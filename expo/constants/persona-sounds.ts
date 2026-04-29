import type { AVPlaybackSource } from "expo-av";

import type { PersonaType } from "@/constants/persona-messages";

export const SOUND_LIBRARY = {
  chill: ["chill_1", "chill_2", "chill_3", "chill_4", "chill_5", "chill_6", "chill_7", "chill_8", "chill_9", "chill_10"],
  coach: ["coach_1", "coach_2", "coach_3", "coach_4", "coach_5", "coach_6", "coach_7", "coach_8", "coach_9", "coach_10"],
  savage: ["savage_1", "savage_2", "savage_3", "savage_4", "savage_5", "savage_6", "savage_7", "savage_8", "savage_9", "savage_10"],
  sneaky: ["sneaky_1", "sneaky_2", "sneaky_3", "sneaky_4", "sneaky_5", "sneaky_6", "sneaky_7", "sneaky_8", "sneaky_9", "sneaky_10"],
  triple_og: ["triple_og_1", "triple_og_2", "triple_og_3", "triple_og_4", "triple_og_5", "triple_og_6", "triple_og_7", "triple_og_8", "triple_og_9", "triple_og_10"],
  sassy: ["sassy_1", "sassy_2", "sassy_3", "sassy_4", "sassy_5", "sassy_6", "sassy_7", "sassy_8", "sassy_9", "sassy_10"],
  diva: ["diva_1", "diva_2", "diva_3", "diva_4", "diva_5"],
} as const satisfies Record<PersonaType, readonly string[]>;

export type PersonaSoundKey = (typeof SOUND_LIBRARY)[PersonaType][number];
export type PersonaSoundPath = `../assets/sounds/${string}.wav`;

const DEFAULT_SOUND_KEY: PersonaSoundKey = "chill_1";

export const SOUND_PATHS: Record<PersonaSoundKey, PersonaSoundPath> = {
  chill_1: "../assets/sounds/Chill_1.wav",
  chill_2: "../assets/sounds/Chill_2.wav",
  chill_3: "../assets/sounds/Chill_3.wav",
  chill_4: "../assets/sounds/Chill_4.wav",
  chill_5: "../assets/sounds/Chill_5.wav",
  chill_6: "../assets/sounds/Chill_6.wav",
  chill_7: "../assets/sounds/Chill_7.wav",
  chill_8: "../assets/sounds/Chill_8.wav",
  chill_9: "../assets/sounds/Chill_9.wav",
  chill_10: "../assets/sounds/Chill_10.wav",
  coach_1: "../assets/sounds/Coach_1.wav",
  coach_2: "../assets/sounds/Coach_2.wav",
  coach_3: "../assets/sounds/Coach_3.wav",
  coach_4: "../assets/sounds/Coach_4.wav",
  coach_5: "../assets/sounds/Coach_5.wav",
  coach_6: "../assets/sounds/Coach_6.wav",
  coach_7: "../assets/sounds/Coach_7.wav",
  coach_8: "../assets/sounds/Coach_8.wav",
  coach_9: "../assets/sounds/Coach_9.wav",
  coach_10: "../assets/sounds/Coach_10.wav",
  savage_1: "../assets/sounds/Savage_1.wav",
  savage_2: "../assets/sounds/Savage_2.wav",
  savage_3: "../assets/sounds/Savage_3.wav",
  savage_4: "../assets/sounds/Savage_4.wav",
  savage_5: "../assets/sounds/Savage_5.wav",
  savage_6: "../assets/sounds/Savage_6.wav",
  savage_7: "../assets/sounds/Savage_7.wav",
  savage_8: "../assets/sounds/Savage_8.wav",
  savage_9: "../assets/sounds/Savage_9.wav",
  savage_10: "../assets/sounds/Savage_10.wav",
  sneaky_1: "../assets/sounds/Sneaky_1.wav",
  sneaky_2: "../assets/sounds/Sneaky_2.wav",
  sneaky_3: "../assets/sounds/Sneaky_3.wav",
  sneaky_4: "../assets/sounds/Sneaky_4.wav",
  sneaky_5: "../assets/sounds/Sneaky_5.wav",
  sneaky_6: "../assets/sounds/Sneaky_6.wav",
  sneaky_7: "../assets/sounds/Sneaky_7.wav",
  sneaky_8: "../assets/sounds/Sneaky_8.wav",
  sneaky_9: "../assets/sounds/Sneaky_9.wav",
  sneaky_10: "../assets/sounds/Sneaky_10.wav",
  triple_og_1: "../assets/sounds/Triple_OG_1.wav",
  triple_og_2: "../assets/sounds/Triple_OG_2.wav",
  triple_og_3: "../assets/sounds/Triple_OG_3.wav",
  triple_og_4: "../assets/sounds/Triple_OG_4.wav",
  triple_og_5: "../assets/sounds/Triple_OG_5.wav",
  triple_og_6: "../assets/sounds/Triple_OG_6.wav",
  triple_og_7: "../assets/sounds/Triple_OG_7.wav",
  triple_og_8: "../assets/sounds/Triple_OG_8.wav",
  triple_og_9: "../assets/sounds/Triple_OG_9.wav",
  triple_og_10: "../assets/sounds/Triple_OG_10.wav",
  sassy_1: "../assets/sounds/Sassy_1.wav",
  sassy_2: "../assets/sounds/Sassy_2.wav",
  sassy_3: "../assets/sounds/Sassy_3.wav",
  sassy_4: "../assets/sounds/Sassy_4.wav",
  sassy_5: "../assets/sounds/Sassy_5.wav",
  sassy_6: "../assets/sounds/Sassy_6.wav",
  sassy_7: "../assets/sounds/Sassy_7.wav",
  sassy_8: "../assets/sounds/Sassy_8.wav",
  sassy_9: "../assets/sounds/Sassy_9.wav",
  sassy_10: "../assets/sounds/Sassy_10.wav",
  diva_1: "../assets/sounds/Diva_Notify_1.wav",
  diva_2: "../assets/sounds/Diva_Notify_2.wav",
  diva_3: "../assets/sounds/Diva_Notify_3.wav",
  diva_4: "../assets/sounds/Diva_Notify_4.wav",
  diva_5: "../assets/sounds/Diva_Notify_5.wav",
};

export const SOUND_SOURCES: Record<PersonaSoundKey, AVPlaybackSource> = {
  chill_1: { uri: "https://r2-pub.rork.com/attachments/m1p3y5hvznb9iujmesabw" },
  chill_2: { uri: "https://r2-pub.rork.com/attachments/l940vordscitvidbydt66" },
  chill_3: { uri: "https://r2-pub.rork.com/attachments/6lm5in38tc36vzzx016id" },
  chill_4: { uri: "https://r2-pub.rork.com/attachments/t1wn5x90g60u7c7acj39k" },
  chill_5: { uri: "https://r2-pub.rork.com/attachments/7dw8tn5s697zv7taiypvz" },
  chill_6: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/3jfatg5fk71blq58u57zy.wav" },
  chill_7: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/cnd90y0neiy2m60e2bdqa.wav" },
  chill_8: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/d2gzlwnj06vbthhi7quqq.wav" },
  chill_9: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/rxx4tjpzgzb0swz7vfgdt.wav" },
  chill_10: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/eb644a44mcnyrmcu4egs9.wav" },
  coach_1: { uri: "https://r2-pub.rork.com/attachments/g7oh2slvmn7dro7klzp0y" },
  coach_2: { uri: "https://r2-pub.rork.com/attachments/p98u63ykcwgkgpo95kpt5" },
  coach_3: { uri: "https://r2-pub.rork.com/attachments/saend5gdzzgpv5ngtj231" },
  coach_4: { uri: "https://r2-pub.rork.com/attachments/e0k22conipzqzrws7xaw5" },
  coach_5: { uri: "https://r2-pub.rork.com/attachments/upjhdlafxdvcehzkbvq5j" },
  coach_6: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/y1tm4337i53f4d7z8n6mn.wav" },
  coach_7: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/6a1zdg4wrdqk5fxgmgusx.wav" },
  coach_8: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/otri5jmcn2xmpfqq3wo1z.wav" },
  coach_9: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/e0nwy4g6ycmkandq4s7j0.wav" },
  coach_10: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/19g06bvwnlwes2zdi02n3.wav" },
  savage_1: { uri: "https://r2-pub.rork.com/attachments/ldf5dcxni7un6g4909n7y" },
  savage_2: { uri: "https://r2-pub.rork.com/attachments/nrjnhx3lr729w0ar1i09i" },
  savage_3: { uri: "https://r2-pub.rork.com/attachments/s81x8ahu5zr5z3gl4inh1" },
  savage_4: { uri: "https://r2-pub.rork.com/attachments/e48apy4gpen8953ridgm6" },
  savage_5: { uri: "https://r2-pub.rork.com/attachments/f793bugj9yaay28fd4ix0" },
  savage_6: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/xx4zydwkgkgimgn4xhnr2.wav" },
  savage_7: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/hmje9qlf030yno83jau3c.wav" },
  savage_8: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/g1i8helkptpe00yvvk4u8.wav" },
  savage_9: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/4kg98w0y2uxrjqocjm8lk.wav" },
  savage_10: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/li9z7co9n8otmfjl0egm8.wav" },
  sneaky_1: { uri: "https://r2-pub.rork.com/attachments/in4u5wlzqrq89jexfgs2s" },
  sneaky_2: { uri: "https://r2-pub.rork.com/attachments/grv16hubg94bmmn8o8h6s" },
  sneaky_3: { uri: "https://r2-pub.rork.com/attachments/2z7qsk2zwe8az7dwdhd5h" },
  sneaky_4: { uri: "https://r2-pub.rork.com/attachments/wke4poxjd4tjl2szlwh8p" },
  sneaky_5: { uri: "https://r2-pub.rork.com/attachments/7rc9y3s5rxl95zzdhp0xo" },
  sneaky_6: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/7d95gw3f0vbi3krhl54nf.wav" },
  sneaky_7: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/9t43l7y62tg1lxwez46p2.wav" },
  sneaky_8: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/mq2ddl99xbc3hjx9w6o4y.wav" },
  sneaky_9: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/049p6krj8462y1ggvkkhd.wav" },
  sneaky_10: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/flsvu8bxyf93lw5vpj4zt.wav" },
  triple_og_1: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/ialuteaie6q1dtqam50hi.wav" },
  triple_og_2: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/9dcj67c5aj2gb5edgn3cp.wav" },
  triple_og_3: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/09us346llrs0zeoawj15t.wav" },
  triple_og_4: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/mnjwrl3mjtwun2k9f827t.wav" },
  triple_og_5: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/aztqbeum5tbcmaznbm1gy.wav" },
  triple_og_6: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/15io99fckldn1lqdmdy78.wav" },
  triple_og_7: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/r4exawo1d3mm5xko3qzhe.wav" },
  triple_og_8: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/rxxv2511wcfwpzsv44vgk.wav" },
  triple_og_9: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/yfzrij97gb5tw31lgoj0r.wav" },
  triple_og_10: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/2i4tj2zd79kv1m90byv0w.wav" },
  sassy_1: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/bdrjtt97j529ietgk2ism.wav" },
  sassy_2: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/kljfo3p7mip7a862gdfdf.wav" },
  sassy_3: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/nzffnvmekvu8wkmb5fw69.wav" },
  sassy_4: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/217smg75x4gzptzvoc0ne.wav" },
  sassy_5: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/83g4jyt8p1dct2qft8mx4.wav" },
  sassy_6: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/bdrjtt97j529ietgk2ism.wav" },
  sassy_7: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/kljfo3p7mip7a862gdfdf.wav" },
  sassy_8: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/nzffnvmekvu8wkmb5fw69.wav" },
  sassy_9: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/217smg75x4gzptzvoc0ne.wav" },
  sassy_10: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/83g4jyt8p1dct2qft8mx4.wav" },
  diva_1: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/o0mwysnyz18pg0vnfdo6f.wav" },
  diva_2: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/vpyzu8gjrp3et801zomb0.wav" },
  diva_3: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/0ye1sckjbzrumpvn2to98.wav" },
  diva_4: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/9dnw2546lxs26irb4ymh0.wav" },
  diva_5: { uri: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/zmgnlnj49ov3y3j18v847.wav" },
};

export const SOUND_REMOTE_URLS: Record<PersonaSoundKey, string> = {
  chill_1: "https://r2-pub.rork.com/attachments/m1p3y5hvznb9iujmesabw",
  chill_2: "https://r2-pub.rork.com/attachments/l940vordscitvidbydt66",
  chill_3: "https://r2-pub.rork.com/attachments/6lm5in38tc36vzzx016id",
  chill_4: "https://r2-pub.rork.com/attachments/t1wn5x90g60u7c7acj39k",
  chill_5: "https://r2-pub.rork.com/attachments/7dw8tn5s697zv7taiypvz",
  chill_6: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/3jfatg5fk71blq58u57zy.wav",
  chill_7: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/cnd90y0neiy2m60e2bdqa.wav",
  chill_8: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/d2gzlwnj06vbthhi7quqq.wav",
  chill_9: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/rxx4tjpzgzb0swz7vfgdt.wav",
  chill_10: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/eb644a44mcnyrmcu4egs9.wav",
  coach_1: "https://r2-pub.rork.com/attachments/g7oh2slvmn7dro7klzp0y",
  coach_2: "https://r2-pub.rork.com/attachments/p98u63ykcwgkgpo95kpt5",
  coach_3: "https://r2-pub.rork.com/attachments/saend5gdzzgpv5ngtj231",
  coach_4: "https://r2-pub.rork.com/attachments/e0k22conipzqzrws7xaw5",
  coach_5: "https://r2-pub.rork.com/attachments/upjhdlafxdvcehzkbvq5j",
  coach_6: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/y1tm4337i53f4d7z8n6mn.wav",
  coach_7: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/6a1zdg4wrdqk5fxgmgusx.wav",
  coach_8: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/otri5jmcn2xmpfqq3wo1z.wav",
  coach_9: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/e0nwy4g6ycmkandq4s7j0.wav",
  coach_10: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/19g06bvwnlwes2zdi02n3.wav",
  savage_1: "https://r2-pub.rork.com/attachments/ldf5dcxni7un6g4909n7y",
  savage_2: "https://r2-pub.rork.com/attachments/nrjnhx3lr729w0ar1i09i",
  savage_3: "https://r2-pub.rork.com/attachments/s81x8ahu5zr5z3gl4inh1",
  savage_4: "https://r2-pub.rork.com/attachments/e48apy4gpen8953ridgm6",
  savage_5: "https://r2-pub.rork.com/attachments/f793bugj9yaay28fd4ix0",
  savage_6: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/xx4zydwkgkgimgn4xhnr2.wav",
  savage_7: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/hmje9qlf030yno83jau3c.wav",
  savage_8: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/g1i8helkptpe00yvvk4u8.wav",
  savage_9: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/4kg98w0y2uxrjqocjm8lk.wav",
  savage_10: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/li9z7co9n8otmfjl0egm8.wav",
  sneaky_1: "https://r2-pub.rork.com/attachments/in4u5wlzqrq89jexfgs2s",
  sneaky_2: "https://r2-pub.rork.com/attachments/grv16hubg94bmmn8o8h6s",
  sneaky_3: "https://r2-pub.rork.com/attachments/2z7qsk2zwe8az7dwdhd5h",
  sneaky_4: "https://r2-pub.rork.com/attachments/wke4poxjd4tjl2szlwh8p",
  sneaky_5: "https://r2-pub.rork.com/attachments/7rc9y3s5rxl95zzdhp0xo",
  sneaky_6: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/7d95gw3f0vbi3krhl54nf.wav",
  sneaky_7: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/9t43l7y62tg1lxwez46p2.wav",
  sneaky_8: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/mq2ddl99xbc3hjx9w6o4y.wav",
  sneaky_9: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/049p6krj8462y1ggvkkhd.wav",
  sneaky_10: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/flsvu8bxyf93lw5vpj4zt.wav",
  triple_og_1: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/ialuteaie6q1dtqam50hi.wav",
  triple_og_2: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/9dcj67c5aj2gb5edgn3cp.wav",
  triple_og_3: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/09us346llrs0zeoawj15t.wav",
  triple_og_4: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/mnjwrl3mjtwun2k9f827t.wav",
  triple_og_5: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/aztqbeum5tbcmaznbm1gy.wav",
  triple_og_6: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/15io99fckldn1lqdmdy78.wav",
  triple_og_7: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/r4exawo1d3mm5xko3qzhe.wav",
  triple_og_8: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/rxxv2511wcfwpzsv44vgk.wav",
  triple_og_9: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/yfzrij97gb5tw31lgoj0r.wav",
  triple_og_10: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/2i4tj2zd79kv1m90byv0w.wav",
  sassy_1: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/bdrjtt97j529ietgk2ism.wav",
  sassy_2: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/kljfo3p7mip7a862gdfdf.wav",
  sassy_3: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/nzffnvmekvu8wkmb5fw69.wav",
  sassy_4: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/217smg75x4gzptzvoc0ne.wav",
  sassy_5: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/83g4jyt8p1dct2qft8mx4.wav",
  sassy_6: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/bdrjtt97j529ietgk2ism.wav",
  sassy_7: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/kljfo3p7mip7a862gdfdf.wav",
  sassy_8: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/nzffnvmekvu8wkmb5fw69.wav",
  sassy_9: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/217smg75x4gzptzvoc0ne.wav",
  sassy_10: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/83g4jyt8p1dct2qft8mx4.wav",
  diva_1: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/o0mwysnyz18pg0vnfdo6f.wav",
  diva_2: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/vpyzu8gjrp3et801zomb0.wav",
  diva_3: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/0ye1sckjbzrumpvn2to98.wav",
  diva_4: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/9dnw2546lxs26irb4ymh0.wav",
  diva_5: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/zmgnlnj49ov3y3j18v847.wav",
};

export type PersonaSoundSelection = {
  key: PersonaSoundKey;
  path: PersonaSoundPath;
  source: AVPlaybackSource;
};

export function getSoundPlaybackUri(soundFile: PersonaSoundKey): string {
  return SOUND_REMOTE_URLS[soundFile] ?? SOUND_REMOTE_URLS[DEFAULT_SOUND_KEY];
}

export function getRandomSoundSelection(persona: PersonaType): PersonaSoundSelection {
  const sounds = SOUND_LIBRARY[persona];
  const index = Math.floor(Math.random() * sounds.length);
  const key = sounds[index] ?? DEFAULT_SOUND_KEY;
  const path = SOUND_PATHS[key] ?? SOUND_PATHS[DEFAULT_SOUND_KEY];
  const source = SOUND_SOURCES[key] ?? SOUND_SOURCES[DEFAULT_SOUND_KEY];

  console.log("[PersonaSounds] Selected sound", {
    persona,
    key,
    path,
    playbackUri: getSoundPlaybackUri(key),
  });

  return {
    key,
    path,
    source,
  };
}

export function getRandomSound(persona: PersonaType): PersonaSoundPath {
  return getRandomSoundSelection(persona).path;
}

export function getSoundKeyFromPath(soundPath: PersonaSoundPath): PersonaSoundKey {
  const soundEntry = (Object.entries(SOUND_PATHS) as [PersonaSoundKey, PersonaSoundPath][]) .find(([, path]) => path === soundPath);
  return soundEntry?.[0] ?? DEFAULT_SOUND_KEY;
}

export function getRandomSoundSource(persona: PersonaType): AVPlaybackSource {
  return getRandomSoundSelection(persona).source;
}
