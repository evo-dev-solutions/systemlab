// English first, eleven more languages on demand. HTML-marked strings come from the dictionaries only, never from user input.
import ar from './locales/ar';
import de from './locales/de';
import es from './locales/es';
import it from './locales/it';
import ja from './locales/ja';
import no from './locales/no';
import pt from './locales/pt';
import sv from './locales/sv';
import zh from './locales/zh';

/** Same twelve languages as the EvoDev Solutions website. Latin American Spanish shares the Spanish dictionary. */
export const LANGS = ['en', 'fr', 'es', 'es-419', 'pt', 'it', 'de', 'sv', 'no', 'ar', 'ja', 'zh'] as const;
export type Lang = (typeof LANGS)[number];

/** Each language named in itself, for the language menu. */
export const LANG_NAMES: Readonly<Record<Lang, string>> = {
  en: 'English',
  fr: 'Français',
  es: 'Español',
  'es-419': 'Español (Latinoamérica)',
  pt: 'Português',
  it: 'Italiano',
  de: 'Deutsch',
  sv: 'Svenska',
  no: 'Norsk',
  ar: 'العربية',
  ja: '日本語',
  zh: '中文',
};

const LOCALES: Readonly<Record<Lang, string>> = {
  en: 'en-US',
  fr: 'fr-FR',
  es: 'es-ES',
  'es-419': 'es-419',
  pt: 'pt-BR',
  it: 'it-IT',
  de: 'de-DE',
  sv: 'sv-SE',
  no: 'nb-NO',
  ar: 'ar',
  ja: 'ja-JP',
  zh: 'zh-CN',
};

export const isLang = (v: unknown): v is Lang => typeof v === 'string' && (LANGS as readonly string[]).includes(v);

const en = {
  'meta.title': 'SystemLab — distributed systems simulator',
  'meta.description':
    'Draw an architecture and stress it: load balancers, caches, replicas, queues, rate limits and failures, simulated live in your browser.',
  skip: 'Skip to the canvas',
  theme: 'Toggle light or dark theme',
  'lang.label': 'Language',
  'lang.title': 'Choose a language',
  'nav.source': 'Source ↗',
  'nav.scenarios': 'Scenarios',
  'nav.compare': 'Compare',
  'nav.file': 'File',
  'file.new': 'New empty canvas',
  'file.export': 'Export JSON',
  'file.import': 'Import JSON…',
  'file.share': 'Copy share link',
  'palette.title': 'Components',
  'palette.hint': 'Drag onto the canvas, or press Enter to add.',
  'kind.client': 'Clients',
  'kind.ratelimit': 'Rate limiter',
  'kind.lb': 'Load balancer',
  'kind.service': 'Service',
  'kind.cache': 'Cache',
  'kind.queue': 'Queue',
  'kind.db': 'Database',
  'kinddesc.client': 'Generates the traffic you configure below.',
  'kinddesc.ratelimit': 'Token bucket: rejects excess with 429.',
  'kinddesc.lb': 'Spreads requests over healthy targets.',
  'kinddesc.service': 'Workers with CPU time, a queue and timeouts.',
  'kinddesc.cache': 'Answers reads from memory on a hit.',
  'kinddesc.queue': 'Acknowledges now, processes later.',
  'kinddesc.db': 'Connection pool, primary and read replicas.',
  'sim.badge': 'Simulated',
  'sim.badgeTitle': 'Every number here comes from a discrete-event model of your diagram, not from real infrastructure.',
  'ctl.play': 'Run',
  'ctl.pause': 'Pause',
  'ctl.reset': 'Restart',
  'ctl.speed': 'Speed',
  'ctl.clock': 'Simulated time',
  'traffic.title': 'Traffic',
  'traffic.rps': 'Peak requests / s',
  'traffic.pattern': 'Pattern',
  'traffic.read': 'Reads',
  'pattern.steady': 'Steady',
  'pattern.ramp': 'Ramp up',
  'pattern.spike': 'Spikes',
  'pattern.wave': 'Waves',
  'metric.throughput': 'Throughput',
  'metric.p50': 'p50',
  'metric.p95': 'p95',
  'metric.p99': 'p99',
  'metric.errors': 'Errors',
  'metric.offered': 'offered',
  'unit.rps': 'req/s',
  'unit.ms': 'ms',
  'insp.empty':
    'Select a component or a connection to tune it. Drag from the ● handle of a component to another to connect them.',
  'insp.label': 'Name',
  'insp.delete': 'Delete',
  'insp.fail': 'Inject failure',
  'insp.recover': 'Recover',
  'insp.live': 'Live (simulated)',
  'insp.edge': 'Connection',
  'insp.latency': 'Network latency (ms, one way)',
  'insp.down': 'DOWN',
  'param.rate': 'Rate (req/s)',
  'param.burst': 'Burst',
  'param.algorithm': 'Algorithm',
  'param.overheadMs': 'Overhead (ms)',
  'param.instances': 'Instances',
  'param.concurrency': 'Workers per instance',
  'param.serviceMs': 'Mean CPU time (ms)',
  'param.maxQueue': 'Queue per instance',
  'param.timeoutMs': 'Timeout (ms)',
  'param.autoscale': 'Autoscale',
  'param.maxInstances': 'Max instances',
  'param.memPerReqKb': 'Memory per request (KB)',
  'param.hitRatio': 'Hit ratio',
  'param.latencyMs': 'Latency (ms)',
  'param.capacity': 'Capacity (messages)',
  'param.consumers': 'Consumers',
  'param.ackMs': 'Ack time (ms)',
  'param.replicas': 'Read replicas',
  'param.poolSize': 'Pool per node',
  'param.readMs': 'Mean read (ms)',
  'param.writeMs': 'Mean write (ms)',
  'param.failoverS': 'Failover (s)',
  'opt.round-robin': 'Round robin',
  'opt.least-conn': 'Least connections',
  'stat.load': 'Load',
  'stat.queue': 'Queued',
  'stat.handled': 'Handled',
  'stat.errors': 'Errors',
  'stat.mem': 'Memory',
  'stat.instances': 'Instances',
  'stat.hit': 'Hit rate',
  'stat.primary': 'Primary',
  'stat.replicas': 'Replicas',
  'stat.tokens': 'Tokens',
  'stat.lag': 'Backlog',
  'stat.up': 'up',
  'stat.downWord': 'down',
  'ev.down': '{node} failed (injected)',
  'ev.up': '{node} recovered',
  'ev.primaryDown': '{node}: primary lost, promoting a replica in {s} s',
  'ev.promoted': '{node}: replica promoted, {n} replica(s) left',
  'ev.dbDown': '{node}: primary lost and no replica to promote',
  'ev.scaleUpStart': '{node}: scaling up (10 s to boot)',
  'ev.scaleUp': '{node}: now {n} instances',
  'ev.scaleDown': '{node}: scaled down to {n} instances',
  'log.title': 'Event log',
  'log.empty': 'Events such as failures, failovers and autoscaling appear here.',
  'sc.title': 'Scenarios',
  'sc.intro': 'Each scenario starts with a problem. Change the diagram until the goal turns green, or ask for a solution.',
  'sc.load': 'Open',
  'sc.goal': 'Goal',
  'sc.solution': 'Show a solution',
  'sc.met': 'Goal met',
  'sc.notMet': 'Not yet',
  'sc.warming': 'Measuring…',
  'sc.failure': 'A failure is scripted at {s} s.',
  'goal.p95': 'p95 ≤ {v} ms',
  'goal.errors': 'errors ≤ {v}%',
  'goal.rps': '≥ {v} req/s served',
  'sc.single.name': 'One server',
  'sc.single.text': 'A single API instance faces 900 req/s. Its workers saturate, the queue fills and users wait. Scale it out.',
  'sc.scale.name': 'Losing a server',
  'sc.scale.text':
    'Three API servers behind a load balancer. One will die at 15 s. Does the load balancer route around it, and is there enough headroom left?',
  'sc.cache.name': 'Slow database',
  'sc.cache.text':
    'Reads take 25 ms and the pool is small. The cache is installed but cold (0% hits). Warm it up and watch the database breathe.',
  'sc.replicas.name': 'Database failover',
  'sc.replicas.text':
    'The database primary dies at 15 s. Without a replica everything fails. Add read replicas so reads continue and one gets promoted.',
  'sc.ratelimit.name': 'Traffic spike',
  'sc.ratelimit.text':
    'Spikes reach 2,400 req/s. Queuing everything makes every user wait. Tighten the rate limiter to shed the excess fast.',
  'sc.queue.name': 'Write bursts',
  'sc.queue.text':
    'Bursts of writes overwhelm the worker the API calls synchronously. Put a queue in between so the API can acknowledge immediately.',
  'cmp.title': 'Compare two architectures',
  'cmp.intro': 'Save the current diagram as A or B, then run both for 60 simulated seconds under the same traffic.',
  'cmp.saveA': 'Use current as A',
  'cmp.saveB': 'Use current as B',
  'cmp.run': 'Run comparison',
  'cmp.empty': 'empty',
  'cmp.running': 'Simulating…',
  'cmp.close': 'Close',
  'cmp.a': 'A',
  'cmp.b': 'B',
  'cmp.saved': 'saved: {name}',
  'chart.latency': 'p95 latency (ms)',
  'chart.throughput': 'Throughput (req/s)',
  'toast.copied': 'Share link copied',
  'toast.exported': 'Architecture exported',
  'toast.imported': 'Architecture imported',
  'toast.importFailed': 'Import failed: {msg}',
  'toast.badLink': 'The shared link is invalid; opening the default scenario.',
  'toast.cantConnect': '{from} cannot call {to}',
  'toast.exists': 'Already connected',
  'toast.solution': 'Solution applied: compare the goal now',
  'empty.title': 'An empty canvas',
  'empty.text': 'Add Clients, then a Service, then connect them. Or open a scenario.',
  'onboard.title': 'Welcome to SystemLab',
  'onboard.text':
    'This is a live, simulated system. Press Run, then click any component to tune it or inject a failure. Every number is simulated, not measured.',
  'onboard.ok': 'Got it',
  'help.keys': 'Shortcuts: Space run/pause · Delete remove · F fail/recover · R restart · arrows move selection',
  'canvas.label': 'Architecture canvas',
  footer: 'SystemLab is open source (MIT). Metrics are produced by a discrete-event model, not measured on real systems.',
  noscript: 'SystemLab needs JavaScript to run its simulation.',
};

type Key = keyof typeof en;

const fr: Record<Key, string> = {
  'meta.title': 'SystemLab — simulateur de systèmes distribués',
  'meta.description':
    'Dessine une architecture et mets-la à l’épreuve : répartiteurs, caches, réplicas, files, limites de débit et pannes, simulés en direct dans ton navigateur.',
  skip: 'Aller au canevas',
  theme: 'Basculer thème clair ou sombre',
  'lang.label': 'Langue',
  'lang.title': 'Choisir une langue',
  'nav.source': 'Code ↗',
  'nav.scenarios': 'Scénarios',
  'nav.compare': 'Comparer',
  'nav.file': 'Fichier',
  'file.new': 'Nouveau canevas vide',
  'file.export': 'Exporter en JSON',
  'file.import': 'Importer un JSON…',
  'file.share': 'Copier le lien de partage',
  'palette.title': 'Composants',
  'palette.hint': 'Glisse sur le canevas, ou appuie sur Entrée pour ajouter.',
  'kind.client': 'Clients',
  'kind.ratelimit': 'Limiteur de débit',
  'kind.lb': 'Répartiteur de charge',
  'kind.service': 'Service',
  'kind.cache': 'Cache',
  'kind.queue': 'File',
  'kind.db': 'Base de données',
  'kinddesc.client': 'Génère le trafic réglé plus bas.',
  'kinddesc.ratelimit': 'Seau à jetons : rejette l’excès en 429.',
  'kinddesc.lb': 'Répartit les requêtes sur les cibles saines.',
  'kinddesc.service': 'Workers avec temps CPU, file et délais.',
  'kinddesc.cache': 'Répond aux lectures depuis la mémoire.',
  'kinddesc.queue': 'Accuse réception tout de suite, traite plus tard.',
  'kinddesc.db': 'Pool de connexions, primaire et réplicas.',
  'sim.badge': 'Simulé',
  'sim.badgeTitle':
    'Tous les chiffres viennent d’un modèle à événements discrets de ton schéma, pas d’une infrastructure réelle.',
  'ctl.play': 'Lancer',
  'ctl.pause': 'Pause',
  'ctl.reset': 'Relancer',
  'ctl.speed': 'Vitesse',
  'ctl.clock': 'Temps simulé',
  'traffic.title': 'Trafic',
  'traffic.rps': 'Pic de requêtes / s',
  'traffic.pattern': 'Profil',
  'traffic.read': 'Lectures',
  'pattern.steady': 'Constant',
  'pattern.ramp': 'Montée',
  'pattern.spike': 'Pics',
  'pattern.wave': 'Vagues',
  'metric.throughput': 'Débit',
  'metric.p50': 'p50',
  'metric.p95': 'p95',
  'metric.p99': 'p99',
  'metric.errors': 'Erreurs',
  'metric.offered': 'offertes',
  'unit.rps': 'req/s',
  'unit.ms': 'ms',
  'insp.empty':
    'Sélectionne un composant ou une connexion pour le régler. Tire depuis la poignée ● d’un composant vers un autre pour les relier.',
  'insp.label': 'Nom',
  'insp.delete': 'Supprimer',
  'insp.fail': 'Injecter une panne',
  'insp.recover': 'Rétablir',
  'insp.live': 'En direct (simulé)',
  'insp.edge': 'Connexion',
  'insp.latency': 'Latence réseau (ms, aller)',
  'insp.down': 'EN PANNE',
  'param.rate': 'Débit (req/s)',
  'param.burst': 'Rafale',
  'param.algorithm': 'Algorithme',
  'param.overheadMs': 'Surcoût (ms)',
  'param.instances': 'Instances',
  'param.concurrency': 'Workers par instance',
  'param.serviceMs': 'Temps CPU moyen (ms)',
  'param.maxQueue': 'File par instance',
  'param.timeoutMs': 'Délai max (ms)',
  'param.autoscale': 'Autoscaling',
  'param.maxInstances': 'Instances max',
  'param.memPerReqKb': 'Mémoire par requête (Ko)',
  'param.hitRatio': 'Taux de succès',
  'param.latencyMs': 'Latence (ms)',
  'param.capacity': 'Capacité (messages)',
  'param.consumers': 'Consommateurs',
  'param.ackMs': 'Accusé (ms)',
  'param.replicas': 'Réplicas de lecture',
  'param.poolSize': 'Pool par nœud',
  'param.readMs': 'Lecture moyenne (ms)',
  'param.writeMs': 'Écriture moyenne (ms)',
  'param.failoverS': 'Bascule (s)',
  'opt.round-robin': 'Tourniquet',
  'opt.least-conn': 'Moins de connexions',
  'stat.load': 'Charge',
  'stat.queue': 'En file',
  'stat.handled': 'Traitées',
  'stat.errors': 'Erreurs',
  'stat.mem': 'Mémoire',
  'stat.instances': 'Instances',
  'stat.hit': 'Succès cache',
  'stat.primary': 'Primaire',
  'stat.replicas': 'Réplicas',
  'stat.tokens': 'Jetons',
  'stat.lag': 'Retard',
  'stat.up': 'en service',
  'stat.downWord': 'en panne',
  'ev.down': '{node} en panne (injectée)',
  'ev.up': '{node} rétabli',
  'ev.primaryDown': '{node} : primaire perdu, promotion d’un réplica dans {s} s',
  'ev.promoted': '{node} : réplica promu, {n} réplica(s) restant(s)',
  'ev.dbDown': '{node} : primaire perdu et aucun réplica à promouvoir',
  'ev.scaleUpStart': '{node} : ajout d’une instance (10 s de démarrage)',
  'ev.scaleUp': '{node} : {n} instances',
  'ev.scaleDown': '{node} : réduit à {n} instances',
  'log.title': 'Journal',
  'log.empty': 'Les pannes, bascules et changements d’échelle apparaissent ici.',
  'sc.title': 'Scénarios',
  'sc.intro':
    'Chaque scénario commence par un problème. Modifie le schéma jusqu’à ce que l’objectif passe au vert, ou demande une solution.',
  'sc.load': 'Ouvrir',
  'sc.goal': 'Objectif',
  'sc.solution': 'Voir une solution',
  'sc.met': 'Objectif atteint',
  'sc.notMet': 'Pas encore',
  'sc.warming': 'Mesure en cours…',
  'sc.failure': 'Une panne est programmée à {s} s.',
  'goal.p95': 'p95 ≤ {v} ms',
  'goal.errors': 'erreurs ≤ {v} %',
  'goal.rps': '≥ {v} req/s servies',
  'sc.single.name': 'Un seul serveur',
  'sc.single.text':
    'Une seule instance d’API reçoit 900 req/s. Ses workers saturent, la file se remplit et les utilisateurs attendent. Passe à l’échelle.',
  'sc.scale.name': 'Perdre un serveur',
  'sc.scale.text':
    'Trois serveurs d’API derrière un répartiteur. L’un tombera à 15 s. Le répartiteur l’évite-t-il, et reste-t-il assez de marge ?',
  'sc.cache.name': 'Base de données lente',
  'sc.cache.text':
    'Les lectures prennent 25 ms et le pool est petit. Le cache est installé mais froid (0 % de succès). Réchauffe-le et regarde la base respirer.',
  'sc.replicas.name': 'Bascule de base',
  'sc.replicas.text':
    'Le primaire tombe à 15 s. Sans réplica, tout échoue. Ajoute des réplicas : les lectures continuent et l’un d’eux est promu.',
  'sc.ratelimit.name': 'Pic de trafic',
  'sc.ratelimit.text':
    'Les pics atteignent 2 400 req/s. Tout mettre en file fait attendre tout le monde. Resserre le limiteur pour rejeter l’excès vite.',
  'sc.queue.name': 'Rafales d’écritures',
  'sc.queue.text':
    'Des rafales d’écritures submergent le worker que l’API appelle en synchrone. Place une file entre les deux pour que l’API réponde tout de suite.',
  'cmp.title': 'Comparer deux architectures',
  'cmp.intro': 'Enregistre le schéma courant comme A ou B, puis lance les deux 60 secondes simulées sous le même trafic.',
  'cmp.saveA': 'Prendre l’actuel comme A',
  'cmp.saveB': 'Prendre l’actuel comme B',
  'cmp.run': 'Lancer la comparaison',
  'cmp.empty': 'vide',
  'cmp.running': 'Simulation…',
  'cmp.close': 'Fermer',
  'cmp.a': 'A',
  'cmp.b': 'B',
  'cmp.saved': 'enregistré : {name}',
  'chart.latency': 'Latence p95 (ms)',
  'chart.throughput': 'Débit (req/s)',
  'toast.copied': 'Lien de partage copié',
  'toast.exported': 'Architecture exportée',
  'toast.imported': 'Architecture importée',
  'toast.importFailed': 'Import impossible : {msg}',
  'toast.badLink': 'Le lien partagé est invalide ; ouverture du scénario par défaut.',
  'toast.cantConnect': '{from} ne peut pas appeler {to}',
  'toast.exists': 'Déjà relié',
  'toast.solution': 'Solution appliquée : regarde l’objectif',
  'empty.title': 'Un canevas vide',
  'empty.text': 'Ajoute des Clients, puis un Service, et relie-les. Ou ouvre un scénario.',
  'onboard.title': 'Bienvenue dans SystemLab',
  'onboard.text':
    'Ceci est un système simulé en direct. Appuie sur Lancer, puis clique un composant pour le régler ou y injecter une panne. Tous les chiffres sont simulés, pas mesurés.',
  'onboard.ok': 'Compris',
  'help.keys': 'Raccourcis : Espace lancer/pause · Suppr retirer · F panne/rétablir · R relancer · flèches déplacer',
  'canvas.label': 'Canevas d’architecture',
  footer:
    'SystemLab est open source (MIT). Les métriques viennent d’un modèle à événements discrets, pas de mesures sur des systèmes réels.',
  noscript: 'SystemLab a besoin de JavaScript pour faire tourner sa simulation.',
};

export const DICTS: Readonly<Record<Lang, Record<Key, string>>> = {
  en,
  fr,
  es,
  'es-419': es,
  pt,
  it,
  de,
  sv,
  no,
  ar,
  ja,
  zh,
};
export type I18nKey = Key;

let current: Lang = 'en';

export function getLang(): Lang {
  return current;
}

export function locale(): string {
  return LOCALES[current];
}

/** Reads ?lang=, then the saved choice; English otherwise. */
export function detectLang(search = typeof location === 'undefined' ? '' : location.search): Lang {
  const q = new URLSearchParams(search).get('lang');
  if (isLang(q)) return q;
  try {
    const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem('evo:lang');
    if (isLang(saved)) return saved;
  } catch {
    /* storage disabled */
  }
  return 'en';
}

export function setLang(lang: Lang, persist = true): void {
  current = lang;
  if (persist) {
    try {
      localStorage.setItem('evo:lang', lang);
    } catch {
      /* preference not persisted */
    }
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }
}

export function t(key: Key, vars: Record<string, string | number> = {}): string {
  const s = DICTS[current][key] ?? DICTS.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`));
}

/**
 * Translates static markup: data-i18n="key" sets textContent, data-i18n-html="key" sets trusted innerHTML
 * (dictionary strings only), data-i18n-attr="placeholder:key;aria-label:key" sets attributes.
 */
export function applyStatic(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n as Key);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-html]').forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml as Key);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-attr]').forEach((el) => {
    for (const pair of (el.dataset.i18nAttr ?? '').split(';')) {
      const [attr, key] = pair.split(':');
      if (attr && key) el.setAttribute(attr.trim(), t(key.trim() as Key));
    }
  });
}

export function fmtNum(n: number, digits = 0): string {
  return n.toLocaleString(locale(), { maximumFractionDigits: digits, minimumFractionDigits: digits });
}
