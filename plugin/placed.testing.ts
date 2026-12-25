import { guard, isPlaced, type EnemyActor, type PlacedActor } from '@gameslate/sdk';

/** An actor with its position, which every actor these packs send has; one without fails the test. */
export function placed<T extends EnemyActor>(actor: T): T & PlacedActor {
    guard(isPlaced(actor), () => `${actor.label} was sent with no position`);
    return actor;
}
