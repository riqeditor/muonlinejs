import './style.less';
import { observer } from 'mobx-react-lite';
import { runInAction } from 'mobx';
import { useEffect } from 'react';
import { Store } from '../../../../../store';
import { FIRST_BAG_SLOT } from '../../../../../common/inventoryLayout';

// thegame: Devil Square (tipo 1, NPC Charon em Noria) e Blood Castle (tipo 2, Mensageiro do
// Arcanjo). A janela escolhe o nível do evento pelo nível do personagem (mesmas faixas do
// servidor, config."MiniGameDefinition"; ver servidor/config/11-eventos-niveis.sql), acha o
// ingresso certo na mochila e pede a entrada. Horários: o servidor abre a entrada 5 minutos
// antes de cada evento (horários em UTC).

type Range = { level: number; min: number; max: number; minMg: number; maxMg: number };

const DEVIL_SQUARE: Range[] = [
  { level: 1, min: 15, max: 130, minMg: 10, maxMg: 110 },
  { level: 2, min: 131, max: 180, minMg: 111, maxMg: 160 },
  { level: 3, min: 181, max: 230, minMg: 161, maxMg: 210 },
  { level: 4, min: 231, max: 350, minMg: 211, maxMg: 350 },
];

const BLOOD_CASTLE: Range[] = [
  { level: 1, min: 15, max: 80, minMg: 10, maxMg: 60 },
  { level: 2, min: 81, max: 130, minMg: 61, maxMg: 110 },
  { level: 3, min: 131, max: 180, minMg: 111, maxMg: 160 },
  { level: 4, min: 181, max: 230, minMg: 161, maxMg: 210 },
  { level: 5, min: 231, max: 280, minMg: 211, maxMg: 260 },
  { level: 6, min: 281, max: 330, minMg: 261, maxMg: 310 },
  { level: 7, min: 331, max: 400, minMg: 311, maxMg: 400 },
];

/** Ingresso: Devil's Invitation (14/19) ou Invisibility Cloak (13/18), com nível = nível do evento. */
const TICKET = { 1: { group: 14, num: 19, name: "Devil's Invitation" }, 2: { group: 13, num: 18, name: 'Invisibility Cloak' } };

const NAMES = { 1: 'Devil Square', 2: 'Blood Castle' };

function eventLevelFor(type: 1 | 2): Range | null {
  const isMg = Store.characterClassName.startsWith('Magic');
  const level = Store.playerData.level;
  const table = type === 1 ? DEVIL_SQUARE : BLOOD_CASTLE;
  return table.find(r => (isMg ? level >= r.minMg && level <= r.maxMg : level >= r.min && level <= r.max)) ?? null;
}

function findTicket(type: 1 | 2, level: number): number | null {
  const t = TICKET[type];
  const items = Store.playerData.items;
  for (let slot = FIRST_BAG_SLOT; slot < items.length; slot++) {
    const it = items[slot];
    if (it && it.group === t.group && it.num === t.num && (it.lvl ?? 0) === level) return slot;
  }
  return null;
}

const EntryWindow = observer(() => {
  const entry = Store.miniGameEntry;
  const range = entry ? eventLevelFor(entry.type) : null;

  useEffect(() => {
    if (entry && range) Store.requestMiniGameOpening(entry.type, range.level);
  }, [entry?.type, range?.level]);

  if (!entry) return null;
  const name = NAMES[entry.type];
  const ticket = TICKET[entry.type];
  const ticketSlot = range ? findTicket(entry.type, range.level) : null;
  const opening = Store.miniGameOpening;
  const close = () =>
    runInAction(() => {
      Store.closeNpc();
      Store.miniGameEntry = null;
    });

  return (
    <div className="mini-game-entry mu-window" onPointerDown={e => e.stopPropagation()}>
      <span className="title">{name}</span>
      {!range ? (
        <p>Seu nível ({Store.playerData.level}) ainda não permite entrar no {name}.</p>
      ) : (
        <>
          <p>
            Para o seu nível: <b>{name} {range.level}</b>
          </p>
          <p>
            Ingresso: <b>{ticket.name} +{range.level}</b>{' '}
            {ticketSlot === null ? <span className="missing">(você não tem)</span> : <span className="ok">(na mochila)</span>}
          </p>
          <p className="opening">
            {opening === null
              ? 'Consultando o horário…'
              : opening.minutes === 0
                ? 'A entrada está aberta agora!'
                : `A entrada abre em ${opening.minutes} minuto(s).`}
          </p>
        </>
      )}
      <div className="buttons">
        <button
          className="mu-button"
          disabled={!range || ticketSlot === null}
          onClick={() => range && ticketSlot !== null && Store.enterMiniGame(entry.type, range.level, ticketSlot)}
        >
          Entrar
        </button>
        <button className="mu-button small" onClick={close}>
          Fechar
        </button>
      </div>
      <span className="hint">
        {entry.type === 1
          ? 'O Devil Square abre a cada 4 horas. Ganhe pontos matando monstros.'
          : 'O Blood Castle abre a cada 4 horas. Quebre o portão, a estátua e leve a arma ao Arcanjo.'}
      </span>
    </div>
  );
});

const Hud = observer(() => {
  const hud = Store.miniGameHud;
  if (!hud) return null;
  const minutes = hud.remainSeconds !== undefined ? Math.floor(hud.remainSeconds / 60) : null;
  const seconds = hud.remainSeconds !== undefined ? hud.remainSeconds % 60 : null;
  return (
    <div className="mini-game-hud">
      <span className="name">{NAMES[hud.type]}</span>
      {minutes !== null && (
        <span className="time">
          {minutes}:{String(seconds).padStart(2, '0')}
        </span>
      )}
      {hud.toKill !== undefined && hud.toKill > 0 && (
        <span className="kills">
          Monstros: {hud.killed ?? 0} / {hud.toKill}
        </span>
      )}
    </div>
  );
});

const ScoreWindow = observer(() => {
  const score = Store.miniGameScore;
  if (!score) return null;
  return (
    <div className="mini-game-score mu-window" onPointerDown={e => e.stopPropagation()}>
      <span className="title">{score.title}</span>
      <table>
        <thead>
          <tr>
            <th>Jogador</th>
            <th>Pontos</th>
            <th>Exp</th>
            <th>Zen</th>
          </tr>
        </thead>
        <tbody>
          {score.rows.map((r, i) => (
            <tr key={i} className={r.name === Store.characterName ? 'me' : ''}>
              <td>{r.name}</td>
              <td>{r.score.toLocaleString('pt-BR')}</td>
              <td>{r.exp.toLocaleString('pt-BR')}</td>
              <td>{r.money.toLocaleString('pt-BR')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <button className="mu-button small" onClick={() => runInAction(() => (Store.miniGameScore = null))}>
        Fechar
      </button>
    </div>
  );
});

export const MiniGame = observer(() => (
  <>
    <EntryWindow />
    <Hud />
    <ScoreWindow />
  </>
));
