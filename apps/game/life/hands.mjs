// The only way in which a reaction touches the world: every call goes to the
// owner of the objects. Fruit is not in here. The orchard moves it and clears it
// away, the kitten just marks it as eaten.
import {
  closeOffer,
  consumeOffer,
  holdOffer,
  lendOffer,
  nudgeOffer,
  pushOffer,
  restOf,
  returnOffer,
  takeBall
} from './offers.mjs'
import { nextCoinAct } from './coin-acts.mjs'

export const hands = {
  takeBall,
  holdOffer,
  consumeOffer,
  nudgeOffer,
  pushOffer,
  lendOffer,
  returnOffer,
  closeOffer,
  restOf,
  coinAct: nextCoinAct
}
