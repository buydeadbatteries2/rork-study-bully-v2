export type PersonaType = 'chill' | 'sneaky' | 'savage' | 'coach' | 'triple_og' | 'sassy' | 'diva';

export const personaMessages: Record<PersonaType, string[]> = {
  chill: [
    "Hey… quiz time whenever you're ready.",
    "No rush, but your future self is waiting.",
    "Just a reminder… you got this.",
    "Your quiz is chillin'… just like you.",
    "Slide through when you're ready.",
  ],
  sneaky: [
    "Oh… we skipping quizzes today too?",
    "Interesting choice… ignoring your future.",
    "Your grades are watching you.",
    "Must be nice being this relaxed.",
    "Failing builds character, right?",
  ],
  savage: [
    "GET UP. QUIZ. NOW.",
    "Excuses don't pass tests.",
    "You said you wanted better grades. Prove it.",
    "Stop playing. Start studying.",
    "You're wasting time. Fix it.",
  ],
  coach: [
    "Let's lock in. Quiz time.",
    "You're on schedule. Don't break momentum.",
    "Small wins build big results.",
    "You've got this. Let's execute.",
    "Consistency beats everything.",
  ],
  triple_og: [
    "Ayo, it's quiz time. Step up.",
    "Triple OG checking in. Handle your business.",
    "No ducking it now. Lock in and finish strong.",
    "Real ones study before they celebrate. Let's work.",
    "You got the assignment. Now prove you're built for it.",
  ],
  sassy: [
    "Cute outfit. Now open the quiz.",
    "We can be fabulous after you study.",
    "Bestie, the quiz is not going to take itself.",
    "Serving looks is nice. Serving answers is better.",
    "Let's make your grades as polished as your attitude.",
  ],
  diva: [
    "Diva says the spotlight is on your quiz now.",
    "Gloves up, gorgeous. Time to fight for that grade.",
    "Main character energy means finishing the quiz first.",
    "Pearls on, excuses off. Let's study.",
    "Your grade deserves drama-free excellence. Open the quiz.",
  ],
};

export function getRandomPersonaMessage(persona: PersonaType): string {
  const messages = personaMessages[persona];
  const index = Math.floor(Math.random() * messages.length);
  return messages[index] ?? personaMessages.coach[0];
}
