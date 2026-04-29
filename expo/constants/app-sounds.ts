export const APP_SOUND_URLS = {
  buttonClick: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/yg9h667blquqj5rt5ow0g.wav",
  quizBackgroundMusic: "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/x04408j4i4qqni6s4t5f6.wav",
} as const;

export const APP_WELCOME_SOUND_URLS = [
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/cfdaksvk7bganp8gnc4ay.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/m6wpxy0f8w8ho89xd2tpa.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/pk6yr4vyu77uv4y95393m.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/tvbsdmi31fhb08i5y9slr.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/1o14y2l5rl1tox9r5394c.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/yxclgtyn1tkbxll3zamsf.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/cykvs8shklvqrdgzaqig6.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/kzpckzecp7sb1xzq8nhyk.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/l5vvqbxirau4qh1wfzuhh.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/6o5ljctkwjukp1lyc2nxq.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/jhrsmelprrere5x5agcpb.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/ji9wo7966y7zwgu6ws4ay.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/6i3p4cqtoptwnbs79h48m.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/48o4j59lrxigklxph8c3q.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/1840jvere87x2t5ojo8r6.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/6zj3grm4sizgo7t0g819x.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/dg7155bncfv09gwpy7x1b.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/bggtgqj9k5h4g7j3m83l7.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/keomprqzbfk2suyoykz2o.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/x62qc77k20zp8pzpjd8q3.wav",
  "https://pub-e001eb4506b145aa938b5d3badbff6a5.r2.dev/attachments/hxwvgr91zehem9c46t50l.wav",
] as const;

export const QUIZ_BACKGROUND_MUSIC_VOLUME = 0.15;
export const APP_WELCOME_VOLUME = 0.55;

export type AppSoundKey = keyof typeof APP_SOUND_URLS;
export type AppWelcomeSoundUrl = (typeof APP_WELCOME_SOUND_URLS)[number];
