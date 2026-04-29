export type PersonaType = 'chill' | 'sneaky' | 'savage' | 'coach';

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
};

export function getRandomPersonaMessage(persona: PersonaType): string {
  const messages = personaMessages[persona];
  const index = Math.floor(Math.random() * messages.length);
  return messages[index];
}
