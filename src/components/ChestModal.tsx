import React, { useState } from 'react';
import { RARITY_META, TIERS, type ChestRewardItem, type PendingChest } from '../game/ranks';
import { IconChest } from './Icons';

export function ChestModal({
  chest,
  rewards,
  onCollect,
}: {
  chest: PendingChest;
  rewards: ChestRewardItem[];
  onCollect: () => void;
}) {
  const [opened, setOpened] = useState(false);
  const tierDef = TIERS.find((t) => t.id === chest.tier) ?? TIERS[0]!;

  return (
    <div className="modal-bg chest-backdrop" onClick={() => (opened ? onCollect() : setOpened(true))}>
      <div className="chest-card" onClick={(e) => e.stopPropagation()}>
        <div
          className="chest-glow"
          style={{ background: `radial-gradient(circle, ${tierDef.glow} 0%, transparent 72%)` }}
        />
        <span className="chest-tag" style={{ color: tierDef.primary, borderColor: tierDef.primary }}>
          BAÚ DE LIGA • {tierDef.name.toUpperCase()}
        </span>
        <h2>{chest.title}</h2>

        {!opened ? (
          <div className="chest-stage" onClick={() => setOpened(true)}>
            <div className="chest-box-anim" style={{ borderColor: tierDef.primary, boxShadow: `0 0 36px ${tierDef.glow}` }}>
              <IconChest size={74} color={tierDef.primary} />
            </div>
            <p className="chest-hint">Toque no baú para abrir!</p>
            <button className="primary big chest-open-btn" type="button" onClick={() => setOpened(true)}>
              ABRIR BAÚ
            </button>
          </div>
        ) : (
          <div className="chest-rewards-stage">
            <div className="chest-items-grid">
              {rewards.map((item, idx) => {
                const meta = RARITY_META[item.rarity];
                return (
                  <div
                    key={idx}
                    className="chest-reward-pill"
                    style={{ borderColor: meta.color, background: meta.bg, animationDelay: `${idx * 90}ms` }}
                  >
                    <span className="rarity-badge" style={{ color: meta.color }}>{meta.label}</span>
                    <strong>{item.label}</strong>
                  </div>
                );
              })}
            </div>
            <button className="primary big" type="button" onClick={onCollect}>
              RESGATAR TUDO
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
