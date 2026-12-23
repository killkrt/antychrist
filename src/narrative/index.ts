import type { ChronicleEntry } from '../sim/chronicle.ts';
import { TICKS_PER_DAY } from '../sim/clock.ts';
import type { FoodKind } from '../sim/food.ts';
import type { Cause, PredatorKind } from '../sim/predators/predator.ts';

/** The words of the chronicle (CONCEPT §8). The simulation only knows facts. */

const ON_TRAIL: Record<FoodKind, string> = {
  seeds: 'sulla pista dei semi',
  fruit: 'sulla pista del frutto',
  carcass: 'sulla pista dell’insetto morto',
  honeydew: 'sulla pista degli afidi',
};
const FOUND: Record<FoodKind, string> = {
  seeds: 'Trovati dei semi.',
  fruit: 'Trovato un frutto caduto.',
  carcass: 'Trovato un insetto morto.',
  honeydew: 'Trovati gli afidi e la loro melata.',
};
const FINISHED: Record<FoodKind, string> = {
  seeds: 'I semi sono finiti.',
  fruit: 'Del frutto non resta più niente.',
  carcass: 'Dell’insetto morto non resta più niente.',
  honeydew: 'La melata è finita.',
};

const where = (food: FoodKind | null) => (food ? ON_TRAIL[food] : 'sulla pista');
const ants = (count: number) => (count === 1 ? 'una formica' : `${count} formiche`);
const days = (value: number) => (Math.floor(value) === 1 ? 'un giorno' : `${Math.floor(value)} giorni`);
const oneDecimal = (value: number) => (Math.floor(value * 10) / 10).toFixed(1).replace('.', ',');

/** One entry as a sentence. */
export function tell({ kind, food, count, cause, stolen }: ChronicleEntry): string {
  const value = Math.floor(cause?.value ?? 0);
  switch (kind) {
    case 'pineShed':
      return 'Da un pino sono caduti dei pinoli.';
    case 'cherryShed':
      return 'Da un ciliegio è caduto un frutto. Fra tre giorni sarà marcio.';
    case 'oakShed':
      return 'Da una quercia è caduta una ghianda.';
    case 'foodFound':
      return FOUND[food!];
    case 'foodFinished':
      return FINISHED[food!];
    case 'foodRotted':
      return 'Il frutto è marcito.';
    case 'foodAbandoned':
      return 'Gli afidi se ne sono andati: da due giorni non passava nessuno.';
    case 'birdShadow':
      return `L’ombra di un uccello ${where(food)}: ha visto ${ants(value)} allo scoperto.`;
    case 'birdStruck':
      return `Un uccello ha mangiato ${ants(count)} ${where(food)}: ne aveva viste ${value} allo scoperto.`;
    case 'birdMissed':
      return `Un uccello è sceso ${where(food)}, ma non ha preso nessuno.`;
    case 'webWeaving':
      return `Un ragno sta tessendo ${where(food)}: la percorrete da ${days(cause!.value)}.`;
    case 'webReady':
      return `Un ragno ha tessuto ${where(food)}: la percorrevate da ${days(cause!.value)}.`;
    case 'webCaught':
      return count === 1 ? `Una formica è finita nella tela ${where(food)}.` : `${count} formiche sono finite nella tela ${where(food)}.`;
    case 'webGivenUp':
      return 'Il ragno ha rinunciato: sotto la tela non sentiva più la pista.';
    case 'webLeft':
      return 'Il ragno se n’è andato: da due giorni sotto la tela non c’è più pista.';
    case 'flyHovering':
      return `Una mosca ronza ${where(food)}: l’odore è troppo forte.`;
    case 'flyLanded':
      if (count === 0) return `Una mosca è scesa ${where(food)} e tiene ferme le formiche.`;
      return `Una mosca ha deposto un uovo in ${ants(count)} ${where(food)}: ${count === 1 ? 'morirà' : 'moriranno'} il giorno dopo.`;
    case 'flyGaveUp':
      return 'La mosca se n’è andata: l’odore si è indebolito.';
    case 'fliesArrived':
      return 'È estate: sono arrivate le mosche. Le attira l’odore forte.';
    case 'infectedDied':
      return count === 1
        ? 'È morta una formica: il giorno prima una mosca le aveva deposto un uovo addosso.'
        : `Sono morte ${count} formiche: il giorno prima una mosca aveva deposto un uovo in ognuna.`;
    case 'rivalScout':
      return `Un’esploratrice rivale segue la pista verso il nido: è continua per ${value} passi.`;
    case 'rivalLost':
      return 'L’esploratrice rivale ha perso la pista: è tornata a casa senza sapere dove siete.';
    case 'rivalKnows':
      return 'L’esploratrice rivale ha trovato il nido: domani arriverà una razzia.';
    case 'raidComing':
      return 'La colonia rivale arriva in massa: punta dritta al nido.';
    case 'raid': {
      const killed = count === 0 ? 'Nessuna formica è morta' : count === 1 ? 'È morta una formica' : `Sono morte ${count} formiche`;
      return `Razzia della colonia rivale: ${stolen === 1 ? 'rubata una scorta' : `rubate ${stolen} scorte`}. ${killed}.`;
    }
    case 'rainComing':
      return 'L’aria è umida: domani pioverà.';
    case 'rainStarted':
      return 'Piove: tutte al nido. L’acqua lava gli odori e allaga le zone basse.';
    case 'heatArrived':
      return 'È arrivato il gran caldo: a metà giornata chi resta troppo al sole muore.';
    case 'sunstroke':
      return count === 1 ? 'Una formica è morta di caldo: era rimasta troppo a lungo al sole.' : `${count} formiche sono morte di caldo: erano rimaste troppo a lungo al sole.`;
    case 'thaw':
      return count === 0 ? 'È tornata la primavera: nel nido sono vive tutte.' : `È tornata la primavera. L’inverno si è portato via ${ants(count)}.`;
    case 'frozen':
      return 'La colonia non ha superato l’inverno.';
    case 'hunger':
      return count === 1 ? 'Un’operaia è morta di fame: le scorte non bastano.' : `${count} operaie sono morte di fame: le scorte non bastano.`;
    case 'extinct':
      return 'L’ultima operaia è morta.';
  }
}

export interface Reasons {
  /** What the ants did that drew it. */
  reason: string;
  value: string;
  since: string;
  /** What made it worse, if anything. */
  worse: string[];
  /** What keeps it away. */
  advice: string;
}

const REASONS: Record<PredatorKind, { reason: string; value: (cause: Cause) => string; advice: string }> = {
  bird: {
    reason: 'Troppe formiche allo scoperto nello stesso posto.',
    value: ({ value, threshold }) => `${value} formiche allo scoperto. Ne bastano ${threshold}.`,
    advice: 'Dividi la pista, o portala sotto le foglie. Se l’ombra è già a terra, usa l’Allarme.',
  },
  spider: {
    reason: 'Una pista vecchia, vicino a erba o radici.',
    value: ({ value, threshold }) => `Pista di ${oneDecimal(value)} giorni. Ne bastano ${threshold}.`,
    advice: 'Copri con la Repulsione la tela e tutta la pista intorno: un anello non basta. Le formiche passeranno altrove e, dopo due giorni senza pista, il ragno se ne va.',
  },
  fly: {
    reason: 'Un odore troppo forte in un punto solo.',
    value: ({ value, threshold }) => `Odore ${Math.floor(value)}. Basta ${threshold}.`,
    advice: 'Copri il punto con la Repulsione, o lascia svanire l’odore. Poco Richiamo sulle piste affollate.',
  },
  rival: {
    reason: 'Una pista senza interruzioni porta dritta al nido.',
    value: ({ value, threshold }) => `Pista continua per ${value} passi. Ne bastano ${threshold}.`,
    advice: 'Spezza la pista vicino al nido con una chiazza di Repulsione. Funziona finché l’esploratrice è sulla pista, all’andata e al ritorno. Durante la razzia dimezza il furto.',
  },
};

/** The answer to "Why?" (§5.3). `until` is when the predator made up its mind, or now if it has not yet. */
export function explain(kind: PredatorKind, cause: Cause, until: number): Reasons {
  const { reason, value, advice } = REASONS[kind];
  const worse: string[] = [];
  if (cause.remembered) worse.push(kind === 'rival' ? 'Vi hanno già derubate, e se lo ricordano.' : 'Qui vicino aveva già mangiato, e se lo ricorda.');
  if (kind === 'rival' && cause.food === 'carcass') worse.push('L’insetto morto attira anche loro.');
  if (cause.fromPlayer >= 0.5) worse.push(`${Math.round((cause.fromPlayer / cause.value) * 100)}% di quell’odore viene dai tuoi feromoni.`);
  return { reason, value: value(cause), since: `${kind === 'rival' ? 'Ne sentivano l’odore' : 'Teneva d’occhio il posto'} da ${lasting(until - cause.since)}.`, worse, advice };
}

const TICKS_PER_HOUR = TICKS_PER_DAY / 24;

/** A stretch of the game's time, in the words one would use. */
export function lasting(ticks: number): string {
  const hours = Math.floor(ticks / TICKS_PER_HOUR);
  if (hours < 1) return 'meno di un’ora';
  if (hours === 1) return 'un’ora';
  return hours < 48 ? `${hours} ore` : days(hours / 24);
}
