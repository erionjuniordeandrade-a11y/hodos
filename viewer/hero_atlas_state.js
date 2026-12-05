// Canonical presentation state for the front-page atlas controls.
export const HERO_STATES = Object.freeze(['poster', 'loading', 'explore', 'map', 'error']);

const freeze = (state) => Object.freeze(state);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function createHeroState() {
  return freeze({status: 'poster', requestedMode: 'explore', peelPercent: 0, amplitudeMa: 3.5, probeResult: null, error: ''});
}

export function heroTransition(state, event) {
  if (!state || !HERO_STATES.includes(state.status)) throw new TypeError('Unknown hero state');
  if (!event || typeof event.type !== 'string') throw new TypeError('Hero event needs a type');

  switch (event.type) {
    case 'LOAD':
      return freeze({...state, status: 'loading', requestedMode: event.mode === 'map' ? 'map' : 'explore', probeResult: null, error: ''});
    case 'READY':
      return state.status === 'loading' ? freeze({...state, status: state.requestedMode}) : state;
    case 'SELECT_MODE':
      if (!['explore', 'map'].includes(event.mode)) return state;
      if (state.status === 'poster' || state.status === 'error') return freeze({...state, requestedMode: event.mode});
      if (state.status === 'loading') return freeze({...state, requestedMode: event.mode});
      if (!['explore', 'map'].includes(state.status)) return state;
      return freeze({...state, status: event.mode, requestedMode: event.mode, probeResult: null});
    case 'SET_PEEL': {
      const value = Number(event.value);
      return Number.isFinite(value) ? freeze({...state, peelPercent: clamp(Math.round(value), 0, 100)}) : state;
    }
    case 'SET_AMPLITUDE': {
      const value = Number(event.value);
      return Number.isFinite(value) ? freeze({...state, amplitudeMa: clamp(value, 0.5, 15)}) : state;
    }
    case 'PROBE':
      return ['explore', 'map'].includes(state.status) ? freeze({...state, probeResult: event.result ?? null}) : state;
    case 'CLEAR_PROBE':
      return freeze({...state, probeResult: null});
    case 'ERROR':
      return freeze({...state, status: 'error', error: String(event.message || 'The atlas could not be loaded.'), probeResult: null});
    default:
      throw new RangeError(`Unknown hero event: ${event.type}`);
  }
}
