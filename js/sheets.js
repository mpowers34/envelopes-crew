// sheets.js — the bottom-sheet flows: envelope detail & editor, joint envelopes, covering an
// overspent envelope, utilities wrap-up, month close-out, jars, and debts.

import * as S from './storage.js';
import * as M from './model.js';
import * as A from './actions.js';
import { openSheet, amountPicker, envItems, makeRoom, moneyInput, seg, bindSegs, segValue, swatches, toast, envBar } from './ui.js';
import { esc, money, parseMoney, monthKey, monthName, parseDay, sum, uuid } from './util.js';

const fmtDay = (dk) => parseDay(dk).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// ---------- Envelope detail ----------

export function envelopeDetail(envId, { onLog } = {}) {
  openSheet({
    title: S.get('envelopes', envId)?.name || 'Envelope',
    render(el, close, rerender) {
      const env = S.get('envelopes', envId);
      if (!env) { close(); return; }
      el.closest('.sheet').querySelector('.sheet-h h2').textContent = env.name;
      const editable = M.canEdit(env.owner);
      const st = M.envStatus(env);
      const txns = M.txnsFor(env.id);
      const isJoint = env.owner === M.JOINT;
      const linked = env.special === 'share' ? S.get('envelopes', env.link_id) : null;

      let extra = '';
      if (env.special === 'utilities') {
        const u = M.utilitiesStatus(env);
        extra = `<div class="card"><div class="section-h"><h2>Bills this month</h2><span class="tiny muted">${u.rows.filter((r) => r.paid).length} of ${u.rows.length} paid</span></div>
          <div class="list" style="margin-top:6px">${u.rows.map((r) => `<div class="li"><span class="grow">${esc(r.name)}</span><span class="${r.paid ? '' : 'faint'}">${r.paid ? money(r.amount, { cents: true }) : 'not yet'}</span></div>`).join('') || '<div class="help">No bills set up yet. Tap Edit to choose them.</div>'}</div>
          ${u.allPaid && !u.reconciled && editable ? '<button class="btn small-btn" data-a="recon" style="margin-top:8px">See how utilities landed</button>' : ''}</div>`;
      }
      if (isJoint) {
        extra += `<div class="card"><h2>Who puts in what</h2><div class="kv" style="margin-top:10px">${Object.entries(env.shares || {}).map(([uid, a]) =>
          `<span class="k"><span class="dot" style="background:${M.ownerColor(uid)}"></span> ${esc(M.ownerName(uid))}</span><span>${money(a)} / mo</span>`).join('')}</div></div>`;
      }
      if (linked) {
        extra += `<div class="help">This is your share of the joint <b>${esc(linked.name)}</b> envelope. It moves to joint in full each month — spend it from the Joint tab.</div>`;
      }
      if (env.special === 'jar') {
        const jar = S.get('jars', env.link_id);
        extra += `<div class="help">Money in this envelope is your monthly contribution to the <b>${esc(jar?.name || '')}</b> jar. Log a deposit to move it in.</div>`;
      }

      el.innerHTML = `
        ${!editable ? `<div class="readonly-banner">${esc(M.ownerName(env.owner))}'s envelope · view only</div>` : ''}
        ${envBar(env, st, { button: false, showKind: true })}
        <div class="kv">
          <span class="k">Monthly budget</span><span>${money(st.budget)}</span>
          ${st.moved ? `<span class="k">Moved ${st.moved > 0 ? 'in' : 'out'} this month</span><span>${money(st.moved, { sign: true })}</span>` : ''}
          <span class="k">${env.special === 'share' ? 'Sent to joint' : 'Spent'}</span><span>${money(st.spent, { cents: st.spent % 100 !== 0 })}</span>
          <span class="k">Counts as</span><span>${env.special === 'jar' ? 'Jar contribution' : M.KINDS[env.kind]?.label || ''}</span>
        </div>
        ${extra}
        ${editable && env.special !== 'share' ? `
          <div class="btn-row">
            <button class="btn small-btn" data-a="log">${env.special === 'jar' ? 'Log deposit' : env.special === 'debt' ? 'Log payment' : 'Log purchase'}</button>
            <button class="btn small-btn secondary" data-a="edit">Edit</button>
          </div>
          <div class="btn-row">
            <button class="btn small-btn secondary" data-a="in">${st.over ? 'Cover overspend' : 'Add money'}</button>
            <button class="btn small-btn secondary" data-a="out" ${st.available > 0 ? '' : 'disabled'}>Move money out</button>
          </div>` : ''}
        ${editable && env.special === 'share' ? '<button class="btn small-btn secondary" data-a="editjoint">Change shares</button>' : ''}
        <div>
          <div class="section-h"><h2 style="font-size:14px">This month</h2><span class="tiny muted">${txns.length} ${txns.length === 1 ? 'entry' : 'entries'}</span></div>
          <div class="list">${txns.map((t) => {
            const who = isJoint ? ` · ${esc(M.ownerName(t.user_id))}` : '';
            const canDel = editable && (t.user_id === M.meId());
            return `<div class="li"><div class="grow"><div style="font-weight:500">${esc(t.note || '—')}</div><div class="tiny muted">${fmtDay(t.date)}${who}</div></div>
              <span>${money(t.amount, { cents: true })}</span>
              ${canDel ? `<button class="icon-btn plain" data-del="${t.id}" aria-label="Delete ${esc(t.note || 'entry')}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>` : ''}</div>`;
          }).join('') || '<div class="help" style="padding:8px 0">Nothing logged yet this month.</div>'}</div>
        </div>`;

      el.querySelector('[data-a="log"]')?.addEventListener('click', () => { close(); onLog?.(env.id); });
      el.querySelector('[data-a="edit"]')?.addEventListener('click', () => {
        if (isJoint) jointEditor(env.id, { onDone: rerender });
        else envelopeEditor({ owner: env.owner, envId: env.id, onDone: rerender });
      });
      el.querySelector('[data-a="editjoint"]')?.addEventListener('click', () => jointEditor(env.link_id, { onDone: rerender }));
      el.querySelector('[data-a="in"]')?.addEventListener('click', async () => { await coverFlow(env.id); rerender(); });
      el.querySelector('[data-a="out"]')?.addEventListener('click', async () => { await moveOutFlow(env.id); rerender(); });
      el.querySelector('[data-a="recon"]')?.addEventListener('click', () => { close(); utilitiesWrapUp(env.id); });
      el.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
        const t = S.get('txns', b.dataset.del);
        A.deleteTxn(t.id);
        rerender();
        toast('Entry deleted', { action: 'Undo', onAction: () => { A.restoreTxn(t); rerender(); } });
      }));
    },
  });
}

// ---------- Moving money this month ----------

/** Cover an overspent envelope (or top one up) from one or more other envelopes this month. */
export async function coverFlow(envId) {
  const env = S.get('envelopes', envId);
  const st = M.envStatus(env);
  const owner = env.owner === M.JOINT ? M.meId() : env.owner;
  const pulls = await amountPicker({
    title: st.over ? `Cover ${env.name}` : `Add money to ${env.name}`,
    intro: st.over
      ? `${esc(env.name)} is ${money(-st.available, { cents: true })} over. Pick the envelopes to pull from and how much from each. This only changes this month.`
      : 'Pick one or more envelopes and how much to take from each. This only changes this month.',
    items: envItems(M.pullable(owner, envId)).filter((it) => it.max > 0),
    target: st.over ? -st.available : null,
    exact: false,
  });
  if (pulls) {
    A.moveIn(envId, pulls);
    toast(`Moved ${money(sum(pulls, (p) => p.amount), { cents: true })} into ${env.name}`);
  }
  return pulls;
}

export async function moveOutFlow(envId) {
  const env = S.get('envelopes', envId);
  const st = M.envStatus(env);
  const owner = env.owner === M.JOINT ? M.meId() : env.owner;
  const gives = await amountPicker({
    title: `Move money out of ${env.name}`,
    intro: `${money(st.available, { cents: true })} is left in ${esc(env.name)} this month. Where should it go?`,
    items: M.pullable(owner, envId).map((e) => ({ id: e.id, type: 'envelope', label: e.name, color: e.color, max: null, sub: `${money(M.envStatus(e).available)} left` })),
    target: st.available, exact: false, verb: 'Move',
  });
  if (gives) A.moveOut(envId, gives);
  return gives;
}

// ---------- Envelope editor ----------

export function envelopeEditor({ owner, envId = null, onDone } = {}) {
  const env = envId ? S.get('envelopes', envId) : null;
  const isUtil = env?.special === 'utilities';
  const lockedKind = env && ['jar', 'debt', 'share'].includes(env.special);
  const draft = {
    name: env?.name || '', budget: env?.budget || 0, kind: env?.kind || 'guilt',
    color: env?.color ?? (M.envelopesOf(owner).length % M.PALETTE.length),
    bills: (env?.bills || []).map((b) => ({ ...b })),
  };
  openSheet({
    title: env ? `Edit ${env.name}` : 'New envelope',
    render(el, close, rerender) {
      const unassigned = M.unassigned(owner) + (env?.budget || 0);
      el.innerHTML = `
        <label class="field"><span>Name</span><input class="input" name="name" value="${esc(draft.name)}" placeholder="e.g. Groceries" ${isUtil ? '' : ''}></label>
        <label class="field"><span>Monthly budget${env?.special === 'debt' ? ' (set from your debt plan)' : ''}</span>${moneyInput('budget', draft.budget, { attrs: env?.special === 'debt' ? 'readonly' : '' })}
          <span class="help">${unassigned >= 0 ? `${money(unassigned)} of your monthly total isn't in an envelope yet.` : `You're already ${money(-unassigned)} over your monthly total.`}</span></label>
        ${lockedKind ? '' : `<div class="field"><span>How should it count?</span>${seg('kind', Object.entries(M.KINDS).map(([k, v]) => [k, v.label]), draft.kind, { label: 'Envelope type' })}<span class="help" data-kind-help>${M.KINDS[draft.kind].help}</span><span class="help">Saving toward a goal? Make a <a href="#jars">jar</a> instead.</span></div>`}
        ${isUtil ? `<div class="field"><span>Which utilities do you pay each month?</span>
          <div class="chips" data-bills>${[...new Set([...M.UTILITY_CHOICES, ...draft.bills.map((b) => b.name)])].map((n) =>
            `<button type="button" class="chip" role="checkbox" aria-checked="${draft.bills.some((b) => b.name === n)}" data-bill="${esc(n)}">${esc(n)}</button>`).join('')}</div>
          <div class="row"><input class="input" name="newbill" placeholder="Add another (e.g. HOA)"><button type="button" class="btn-chip" data-a="addbill">Add</button></div>
          <span class="help">Log each bill as you pay it. Once they're all in, you'll see how the month landed against the budget.</span></div>` : ''}
        <div class="field"><span>Color</span>${swatches(draft.color)}</div>
        <button class="btn" data-a="save">${env ? 'Save' : 'Add envelope'}</button>
        ${env && !env.special ? '<button class="link-btn danger" data-a="archive">Delete this envelope</button>' : ''}`;

      const sync = () => {
        draft.name = el.querySelector('[name=name]').value;
        draft.budget = parseMoney(el.querySelector('[name=budget]').value);
      };
      bindSegs(el, (name, v) => {
        if (name === 'kind') { draft.kind = v; el.querySelector('[data-kind-help]').textContent = M.KINDS[v].help; }
        if (name === 'color') draft.color = Number(v);
      });
      el.querySelectorAll('[data-bill]').forEach((b) => b.addEventListener('click', () => {
        sync();
        const n = b.dataset.bill;
        const i = draft.bills.findIndex((x) => x.name === n);
        if (i >= 0) draft.bills.splice(i, 1); else draft.bills.push({ id: uuid(), name: n });
        rerender();
      }));
      el.querySelector('[data-a="addbill"]')?.addEventListener('click', () => {
        sync();
        const n = el.querySelector('[name=newbill]').value.trim();
        if (n && !draft.bills.some((x) => x.name === n)) draft.bills.push({ id: uuid(), name: n });
        rerender();
      });
      el.querySelector('[data-a="archive"]')?.addEventListener('click', () => {
        A.archiveEnvelope(env.id);
        close();
        toast(`${env.name} deleted`, { action: 'Undo', onAction: () => S.put('envelopes', env.id, { archived: false }) });
        onDone?.();
      });
      el.querySelector('[data-a="save"]').addEventListener('click', async () => {
        sync();
        if (!draft.name.trim()) { el.querySelector('[name=name]').focus(); return; }
        const delta = draft.budget - (env?.budget || 0);
        const ok = await makeRoom(owner, delta, { excludeId: env?.id, what: env ? `Raising ${draft.name} to ${money(draft.budget)}` : `Adding ${draft.name.trim()}` });
        if (!ok) return;
        const fields = { owner, name: draft.name.trim(), budget: draft.budget, color: draft.color };
        if (!lockedKind) fields.kind = draft.kind;
        if (isUtil) fields.bills = draft.bills;
        if (env) fields.id = env.id;
        A.saveEnvelope(fields);
        close();
        onDone?.();
      });
    },
  });
}

// ---------- Joint envelopes ----------

export function jointEditor(jointId = null, { onDone } = {}) {
  const env = jointId ? S.get('envelopes', jointId) : null;
  const people = M.people();
  const draft = {
    name: env?.name || '', kind: env?.kind || 'must', color: env?.color ?? 7,
    shares: Object.fromEntries(people.map((u) => [u.id, env?.shares?.[u.id] || 0])),
  };
  openSheet({
    title: env ? `Edit ${env.name}` : 'New joint envelope',
    render(el, close) {
      const meId = M.meId();
      el.innerHTML = `
        <div class="help" style="font-size:13px">For shared expenses. Each person's share becomes an envelope in their own budget, and you can both log spending here.</div>
        <label class="field"><span>Name</span><input class="input" name="name" value="${esc(draft.name)}" placeholder="e.g. Rent, Household"></label>
        <div class="field"><span>Monthly contribution</span>
          <div class="stack-sm">${people.map((u) => `<div class="check-row"><span class="dot" style="background:${u.color}"></span><span class="grow">${esc(u.name)}${u.is_demo ? ' <span class="tiny muted">(sample)</span>' : ''}</span>${moneyInput(`share-${u.id}`, draft.shares[u.id], { sm: true })}</div>`).join('')}</div>
          <span class="help" data-total>Total ${money(sum(Object.values(draft.shares)))} a month</span></div>
        <div class="field"><span>How should it count?</span>${seg('kind', Object.entries(M.KINDS).map(([k, v]) => [k, v.label]), draft.kind)}<span class="help">Your share always shows under bills &amp; commitments in your own budget.</span></div>
        <div class="field"><span>Color</span>${swatches(draft.color)}</div>
        ${people.length < 2 ? '<div class="help">Invite your partner in Settings to split this. For now it\'s just your share.</div>' : ''}
        <button class="btn" data-a="save">${env ? 'Save' : 'Create joint envelope'}</button>
        ${env ? '<button class="link-btn danger" data-a="archive">Delete this joint envelope</button>' : ''}`;
      const sync = () => {
        draft.name = el.querySelector('[name=name]').value;
        people.forEach((u) => { draft.shares[u.id] = parseMoney(el.querySelector(`[name="share-${u.id}"]`).value); });
      };
      el.querySelectorAll('input').forEach((i) => i.addEventListener('input', () => { sync(); el.querySelector('[data-total]').textContent = `Total ${money(sum(Object.values(draft.shares)))} a month`; }));
      bindSegs(el, (n, v) => { if (n === 'kind') draft.kind = v; if (n === 'color') draft.color = Number(v); });
      el.querySelector('[data-a="archive"]')?.addEventListener('click', () => {
        S.batch(() => {
          A.archiveEnvelope(env.id);
          S.where('envelopes', (e) => e.special === 'share' && e.link_id === env.id).forEach((e) => A.archiveEnvelope(e.id));
        });
        close(); onDone?.();
      });
      el.querySelector('[data-a="save"]').addEventListener('click', async () => {
        sync();
        if (!draft.name.trim()) { el.querySelector('[name=name]').focus(); return; }
        const oldMine = env?.shares?.[meId] || 0;
        const ok = await makeRoom(meId, draft.shares[meId] - oldMine, { what: `Your ${money(draft.shares[meId])} share of ${draft.name.trim()}` });
        if (!ok) return;
        A.saveJoint({ id: env?.id, name: draft.name.trim(), color: draft.color, kind: draft.kind, shares: draft.shares });
        const others = people.filter((u) => u.id !== meId && draft.shares[u.id] > (env?.shares?.[u.id] || 0));
        close();
        if (others.length) toast(`Added to ${others.map((u) => u.name).join(' & ')}'s budget too. Once accounts are live, they'll be asked to make room.`, { ms: 6000 });
        onDone?.();
      });
    },
  });
}

// ---------- Utilities wrap-up ----------

export function utilitiesWrapUp(envId) {
  const env = S.get('envelopes', envId);
  const u = M.utilitiesStatus(env);
  const userId = env.owner;
  openSheet({
    title: 'Utilities are in',
    render(el, close) {
      const under = u.diff > 0;
      const even = u.diff === 0;
      el.innerHTML = `
        <div class="card"><div class="kv">
          ${u.rows.map((r) => `<span class="k">${esc(r.name)}</span><span>${money(r.amount, { cents: true })}</span>`).join('')}
          <span class="k" style="border-top:1px solid var(--line);padding-top:6px">Actual</span><span style="border-top:1px solid var(--line);padding-top:6px;font-weight:500">${money(u.actual, { cents: true })}</span>
          <span class="k">Budgeted</span><span>${money(u.budget, { cents: true })}</span>
        </div></div>
        <div class="small" style="line-height:1.5">${even ? 'Right on budget. Nice.'
          : under ? `You came in <b class="green">${money(u.diff, { cents: true })} under</b> budget. Where should the extra go?`
          : `Utilities ran <b class="red">${money(-u.diff, { cents: true })} over</b> budget. Pull it from your other envelopes to cover it.`}</div>
        ${under ? `
          <button class="btn secondary" data-a="jar">Put it toward a jar</button>
          <button class="btn secondary" data-a="envs">Move it to other envelopes</button>
          <button class="link-btn" data-a="leave">Leave it in Utilities</button>` : ''}
        ${!under && !even ? '<button class="btn" data-a="cover">Choose envelopes to cover it</button><button class="link-btn" data-a="leave">Not now</button>' : ''}
        ${even ? '<button class="btn" data-a="leave">Done</button>' : ''}`;

      const done = (outcome) => { A.reconcileUtilities(env.id, monthKey(), { actual: u.actual, budget: u.budget, ...outcome }); close(true); };
      el.querySelector('[data-a="leave"]')?.addEventListener('click', () => done({ choice: 'leave' }));
      el.querySelector('[data-a="jar"]')?.addEventListener('click', async () => {
        const jars = M.jarsVisible().filter((j) => M.canEdit(j.owner));
        const picks = await amountPicker({
          title: `Put ${money(u.diff, { cents: true })} toward…`, verb: 'Put',
          items: jars.map((j) => ({ id: j.id, type: 'jar', label: j.name, color: j.color, max: null, sub: `${money(M.jarBalance(j))} of ${money(j.goal)}` })),
          target: u.diff, exact: false, emptyText: 'No jars yet — make one on the Jars tab.',
        });
        if (!picks) return;
        S.batch(() => picks.forEach((p) => A.logTxn({ envelope_id: env.id, amount: p.amount, jar_id: p.id, note: 'Utilities extra', source: 'utilities' })));
        done({ choice: 'jar' });
        toast('Into the jar it goes');
      });
      el.querySelector('[data-a="envs"]')?.addEventListener('click', async () => {
        const gives = await amountPicker({
          title: `Move ${money(u.diff, { cents: true })} to…`, verb: 'Move',
          items: M.pullable(userId, env.id).filter((e) => e.kind !== 'must').map((e) => ({ id: e.id, type: 'envelope', label: e.name, color: e.color, max: null, sub: `${money(M.envStatus(e).available)} left` })),
          target: u.diff, exact: false,
        });
        if (!gives) return;
        A.moveOut(env.id, gives);
        done({ choice: 'envelopes' });
      });
      el.querySelector('[data-a="cover"]')?.addEventListener('click', async () => {
        const pulls = await amountPicker({
          title: `Cover ${money(-u.diff, { cents: true })}`,
          intro: 'Pick one or more envelopes and how much to pull from each. This only changes this month.',
          items: envItems(M.pullable(userId, env.id).filter((e) => e.kind !== 'must')),
          target: -u.diff, exact: true,
        });
        if (!pulls) return;
        A.moveIn(env.id, pulls);
        done({ choice: 'covered' });
      });
    },
  });
}

// ---------- Month close-out ----------

export function monthCloseOut(userId, { onDone } = {}) {
  const pc = M.pendingClose(userId);
  if (!pc) return;
  const last = monthName(pc.month);
  openSheet({
    title: `Close out ${last}`,
    render(el, close) {
      el.innerHTML = `
        <div class="small" style="line-height:1.5">${pc.total > 0 ? `You had <b>${money(pc.total, { cents: true })}</b> left across ${pc.rows.length} envelope${pc.rows.length === 1 ? '' : 's'} in ${last}.` : `Nothing was left over in ${last}.`} Envelopes refill for ${monthName(monthKey())} either way.</div>
        ${pc.jarRows.length ? `<div class="help">Unspent jar contributions go straight into their jars: ${pc.jarRows.map((r) => `${esc(r.env.name)} ${money(r.left, { cents: true })}`).join(', ')}.</div>` : ''}
        ${pc.rows.length ? `<div class="card"><div class="kv">${pc.rows.map((r) => `<span class="k">${esc(r.env.name)}</span><span>${money(r.left, { cents: true })}</span>`).join('')}</div></div>` : ''}
        ${pc.total > 0 ? `
          <button class="btn" data-a="alloc">Put it toward jars or envelopes</button>
          <button class="btn secondary" data-a="reset">Let it reset</button>
          <div class="help">Overspending never carries over. Unused money resets unless you send it somewhere.</div>` : '<button class="btn" data-a="reset">Done</button>'}`;
      el.querySelector('[data-a="reset"]').addEventListener('click', () => { A.closeMonth(userId, pc.month, []); close(); onDone?.(); });
      el.querySelector('[data-a="alloc"]')?.addEventListener('click', async () => {
        const jars = M.jarsVisible().filter((j) => M.canEdit(j.owner));
        const envs = M.envelopesOf(userId).filter((e) => e.kind !== 'must' && !e.special);
        const items = [
          ...jars.map((j) => ({ id: j.id, type: 'jar', label: `Jar · ${j.name}`, color: j.color, max: null, sub: `${money(M.jarBalance(j))} of ${money(j.goal)}` })),
          ...envs.map((e) => ({ id: e.id, type: 'envelope', label: e.name, color: e.color, max: null, sub: `Extra for ${monthName(monthKey())}` })),
        ];
        const picks = await amountPicker({
          title: `Send ${money(pc.total, { cents: true })} to…`, verb: 'Put',
          intro: 'Pick jars or envelopes (for this month) and how much goes to each. Whatever you don\'t place resets.',
          items, target: pc.total, exact: false,
        });
        if (!picks) return;
        A.closeMonth(userId, pc.month, picks);
        close();
        toast(`${money(sum(picks, (p) => p.amount), { cents: true })} carried into ${monthName(monthKey())}`);
        onDone?.();
      });
    },
  });
}

// ---------- Jars ----------

export function jarEditor(jarId = null, { onDone } = {}) {
  const jar = jarId ? S.get('jars', jarId) : null;
  const meId = M.meId();
  const people = M.people();
  const draft = {
    owner: jar?.owner || (people.length > 1 ? M.JOINT : meId),
    name: jar?.name || '', goal: jar?.goal || 0, start: jar?.start_balance || 0, color: jar?.color ?? 0,
    shares: Object.fromEntries(people.map((u) => [u.id, jar?.shares?.[u.id] || 0])),
  };
  openSheet({
    title: jar ? `Edit ${jar.name}` : 'New jar',
    render(el, close, rerender) {
      const contributors = draft.owner === M.JOINT ? people : people.filter((u) => u.id === meId);
      const monthly = sum(contributors, (u) => draft.shares[u.id] || 0);
      const left = Math.max(0, draft.goal - draft.start);
      el.innerHTML = `
        ${jar ? '' : `<div class="field"><span>Whose jar?</span>${seg('owner', [[meId, 'Just me'], [M.JOINT, 'Joint']], draft.owner)}</div>`}
        <label class="field"><span>Saving for</span><input class="input" name="name" value="${esc(draft.name)}" placeholder="e.g. Paris, Emergency fund"></label>
        <div class="btn-row">
          <label class="field"><span>Goal</span>${moneyInput('goal', draft.goal)}</label>
          <label class="field"><span>Already saved</span>${moneyInput('start', draft.start)}</label>
        </div>
        <div class="field"><span>Monthly contribution</span>
          <div class="stack-sm">${contributors.map((u) => `<div class="check-row"><span class="dot" style="background:${u.color}"></span><span class="grow">${esc(u.name)}</span>${moneyInput(`share-${u.id}`, draft.shares[u.id], { sm: true })}</div>`).join('')}</div>
          <span class="help" data-eta>${monthly > 0 && left > 0 ? `About ${Math.ceil(left / monthly)} months to go at ${money(monthly)} a month.` : 'Each contribution becomes an envelope in that person\'s budget.'}</span></div>
        <div class="field"><span>Color</span>${swatches(draft.color)}</div>
        <button class="btn" data-a="save">${jar ? 'Save' : 'Create jar'}</button>
        ${jar ? '<button class="link-btn danger" data-a="archive">Delete this jar</button>' : ''}`;
      const sync = () => {
        draft.name = el.querySelector('[name=name]').value;
        draft.goal = parseMoney(el.querySelector('[name=goal]').value);
        draft.start = parseMoney(el.querySelector('[name=start]').value);
        contributors.forEach((u) => { draft.shares[u.id] = parseMoney(el.querySelector(`[name="share-${u.id}"]`).value); });
      };
      bindSegs(el, (n, v) => {
        sync();
        if (n === 'owner') { draft.owner = v; rerender(); }
        if (n === 'color') draft.color = Number(v);
      });
      el.querySelector('[data-a="archive"]')?.addEventListener('click', () => { A.archiveJar(jar.id); close(); onDone?.(); });
      el.querySelector('[data-a="save"]').addEventListener('click', async () => {
        sync();
        if (!draft.name.trim()) { el.querySelector('[name=name]').focus(); return; }
        const shares = Object.fromEntries(contributors.map((u) => [u.id, draft.shares[u.id] || 0]));
        const ok = await makeRoom(meId, (shares[meId] || 0) - (jar?.shares?.[meId] || 0), { what: `Your ${money(shares[meId] || 0)} a month for ${draft.name.trim()}` });
        if (!ok) return;
        const id = A.saveJar({ id: jar?.id, owner: draft.owner, name: draft.name.trim(), goal: draft.goal, color: draft.color, shares, start_balance: draft.start });
        close();
        onDone?.(id);
      });
    },
  });
}

export function depositSheet(jarId) {
  const jar = S.get('jars', jarId);
  const env = M.jarEnvelopes(jarId).find((e) => e.owner === M.meId());
  const avail = env ? Math.max(0, M.envStatus(env).available) : 0;
  openSheet({
    title: `Add to ${jar.name}`,
    render(el, close) {
      el.innerHTML = `
        <label class="field"><span>Amount</span>${moneyInput('amt', avail || jar.shares?.[M.meId()] || 0)}
          <span class="help">${env ? `${money(avail)} left in your ${esc(jar.name)} envelope this month.` : 'You don\'t have a contribution envelope for this jar, so this is an extra deposit.'}</span></label>
        <button class="btn" data-a="ok">Add to the jar</button>`;
      el.querySelector('[data-a="ok"]').addEventListener('click', () => {
        const amt = parseMoney(el.querySelector('[name=amt]').value);
        if (amt <= 0) return;
        A.depositToJar(jarId, amt);
        close();
        toast(`${money(amt, { cents: true })} added to ${jar.name}`);
      });
    },
  });
}

// ---------- Debts ----------

export function debtEditor(debtId = null, { onDone } = {}) {
  const d = debtId ? S.get('debts', debtId) : null;
  const draft = {
    name: d?.name || '', type: d?.type || 'card', balance: d ? M.debtBalance(d) : 0, apr: d?.apr ?? '',
    method: d?.method || 'daily', min: d?.min_payment || 0, pay: d?.payment || 0, due: d?.due_day || '',
  };
  openSheet({
    title: d ? `Edit ${d.name}` : 'Add a debt',
    render(el, close, rerender) {
      el.innerHTML = `
        <label class="field"><span>Name</span><input class="input" name="name" value="${esc(draft.name)}" placeholder="e.g. Chase Visa"></label>
        <label class="field"><span>Type</span><select class="input" name="type">${Object.entries(M.DEBT_TYPES).map(([k, v]) => `<option value="${k}" ${k === draft.type ? 'selected' : ''}>${v.label}</option>`).join('')}</select></label>
        <div class="btn-row">
          <label class="field"><span>Current balance</span>${moneyInput('balance', draft.balance)}</label>
          <label class="field"><span>Interest rate (APR %)</span><input class="input" name="apr" inputmode="decimal" value="${esc(draft.apr)}" placeholder="e.g. 24.99"></label>
        </div>
        <label class="field"><span>How interest is calculated</span><select class="input" name="method">${Object.entries(M.INTEREST_METHODS).map(([k, v]) => `<option value="${k}" ${k === draft.method ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <div class="btn-row">
          <label class="field"><span>Minimum payment</span>${moneyInput('min', draft.min)}</label>
          <label class="field"><span>Due day of month</span><input class="input" name="due" inputmode="numeric" value="${esc(draft.due)}" placeholder="e.g. 12"></label>
        </div>
        <label class="field"><span>What you plan to pay each month</span>${moneyInput('pay', draft.pay)}
          <span class="help">This feeds your Debt payoff envelope. You can play with numbers on the Debt tab without saving.</span></label>
        ${d ? '<div class="help">Changing the balance treats it as a new statement: payments logged before now stop counting against it.</div>' : ''}
        <button class="btn" data-a="save">${d ? 'Save' : 'Add debt'}</button>
        ${d ? '<button class="link-btn danger" data-a="archive">Remove this debt</button>' : ''}`;
      el.querySelector('[name=type]').addEventListener('change', (e) => {
        draft.type = e.target.value;
        draft.method = M.DEBT_TYPES[draft.type].method;
        el.querySelector('[name=method]').value = draft.method;
      });
      el.querySelector('[data-a="archive"]')?.addEventListener('click', async () => {
        A.archiveDebt(d.id);
        A.syncDebtEnvelope(M.meId());
        close(); onDone?.();
      });
      el.querySelector('[data-a="save"]').addEventListener('click', async () => {
        const v = (n) => el.querySelector(`[name=${n}]`).value;
        const f = {
          owner: d?.owner || M.meId(), name: v('name').trim(), type: v('type'), apr: parseFloat(v('apr')) || 0, method: v('method'),
          min_payment: parseMoney(v('min')), payment: parseMoney(v('pay')), due_day: parseInt(v('due'), 10) || null,
        };
        if (!f.name) { el.querySelector('[name=name]').focus(); return; }
        const bal = parseMoney(v('balance'));
        if (!d || bal !== M.debtBalance(d)) f.balance = bal;
        if (f.payment < f.min_payment) f.payment = f.min_payment;
        const oldPlan = A.debtPlanTotal(f.owner);
        const newPlan = oldPlan - (d?.payment || 0) + f.payment;
        const env = M.debtEnvelope(f.owner);
        const ok = await makeRoom(f.owner, newPlan - (env?.budget || 0), { excludeId: env?.id, what: `A ${money(newPlan)} monthly debt plan` });
        if (!ok) return;
        if (d) f.id = d.id;
        A.saveDebt(f);
        A.syncDebtEnvelope(f.owner, newPlan);
        close();
        onDone?.();
        void rerender;
      });
    },
  });
}
