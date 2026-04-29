import { ImageSourcePropType } from 'react-native';

type PersonaKey = 'chill' | 'sneaky' | 'savage' | 'coach';

const avatarMap: Record<PersonaKey, ImageSourcePropType> = {
  chill: require('@/assets/avatars/chill_light.png'),
  sneaky: require('@/assets/avatars/sneaky_light.png'),
  savage: require('@/assets/avatars/savage_light.png'),
  coach: require('@/assets/avatars/coach_light.png'),
};

export function getPersonaAvatar(persona: PersonaKey): ImageSourcePropType {
  return avatarMap[persona];
}

export type { PersonaKey };
export default avatarMap;
