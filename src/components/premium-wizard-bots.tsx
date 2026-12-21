import React, { useCallback, useMemo, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { api_base } from '@/external/bot-skeleton';
import { CONNECTION_STATUS } from '@/external/bot-skeleton/services/api/observables/connection-status-stream';
import { useApiBase } from '@/hooks/useApiBase';
import './premium-wizard-bots.scss';

type WizardSide = 'OVER' | 'UNDER';
type Market = { symbol: string; name: string; market: string; submarket: string };
type Tick = { digit: number; quote: number; epoch: number };
type Strategy = { label: string; primary: number; recovery: number };
type BotConfig = {
    strategy: string;
    stake: string;
    martingale: string;
    takeProfit: string;
    stopLoss: string;
};

const STRATEGIES: Record<WizardSide, Strategy[]> = {
    OVER: [
        { label: 'Over 1 → recovery Over 3', primary: 1, recovery: 3 },
        { label: 'Over 2 → recovery Over 4', primary: 2, recovery: 4 },
        { label: 'Over 3 → recovery Over 5', primary: 3, recovery: 5 },
    ],
    UNDER: [
        { label: 'Under 8 → recovery Under 6', primary: 8, recovery: 6 },
        { label: 'Under 7 → recovery Under 5', primary: 7, recovery: 5 },
        { label: 'Under 6 → recovery Under 4', primary: 6, recovery: 4 },
    ],
};

const DEFAULT_CONFIG: Record<WizardSide, BotConfig> = {
    OVER: { strategy: '2', stake: '1', martingale: '2', takeProfit: '10', stopLoss: '20' },
    UNDER: { strategy: '7', stake: '1', martingale: '2', takeProfit: '10', stopLoss: '20' },
};

const digitFromQuote = (quote: number, pipSize: number) =>
    Number(Number(quote).toFixed(Math.max(0, Math.min(8, pipSize))).replace('.', '').replace('-', '').slice(-1));

const getTicks = (history: any, pipSize = 2): Tick[] => {
    if (!history?.prices || !history?.times) return [];
    return history.prices.map((price: number, index: number) => ({
        quote: Number(price),
        epoch: Number(history.times[index]),
        digit: digitFromQuote(Number(price), pipSize),
    })).filter((tick: Tick) => Number.isFinite(tick.quote) && Number.isFinite(tick.epoch));
};

const pct = (ticks: Tick[], digits: number[]) => {
    if (!ticks.length) return 100;
    return ticks.filter(tick => digits.includes(tick.digit)).length / ticks.length * 100;
};

const buildConfiguredXml = (source: string, market: Market, side: WizardSide, config: BotConfig) => {
    const strategy = STRATEGIES[side].find(item => String(item.primary) === config.strategy) || STRATEGIES[side][1];
    const parser = new DOMParser();
    const documentXml = parser.parseFromString(source, 'text/xml');
    if (documentXml.querySelector('parsererror')) throw new Error('The LUXEN PRO NEXUS U8 template is not valid Blockly XML.');

    const blocks = Array.from(documentXml.getElementsByTagName('block'));
    const fields = Array.from(documentXml.getElementsByTagName('field'));
    const setNamedField = (name: string, value: string, blockId?: string) => {
        const owner = blockId ? blocks.find(block => block.getAttribute('id') === blockId) : documentXml;
        const field = owner ? Array.from(owner.getElementsByTagName('field')).find(item => item.getAttribute('name') === name) : undefined;
        if (!field) throw new Error('The U8 template is missing Blockly field ' + name + (blockId ? ' in ' + blockId : '') + '.');
        field.textContent = value;
    };
    setNamedField('MARKET_LIST', market.market);
    setNamedField('SUBMARKET_LIST', market.submarket);
    setNamedField('SYMBOL_LIST', market.symbol);
    setNamedField('TYPE_LIST', side === 'OVER' ? 'DIGITOVER' : 'DIGITUNDER');
    setNamedField('NUM', '3', 'blk0046');
    setNamedField('NUM', String(Number(config.stake)), 'blk0025');
    setNamedField('NUM', String(Number(config.stake)), 'blk0026');
    setNamedField('NUM', String(Number(config.takeProfit)), 'blk0027');
    setNamedField('NUM', String(Number(config.stopLoss)), 'blk0028');
    setNamedField('NUM', String(Number(config.martingale)), 'blk0102');

    const predictionFields = ['blk0004', 'blk0008', 'blk0012', 'blk0016', 'blk0017'];
    predictionFields.forEach((id, index) => {
        setNamedField('NUM', String(index === 0 ? strategy.primary : strategy.recovery), id);
    });
    fields.filter(field => field.getAttribute('name') === 'PURCHASE_LIST').forEach(field => {
        field.textContent = side === 'OVER' ? 'DIGITOVER' : 'DIGITUNDER';
    });

    // Replace U8's random pre-purchase selector with the requested live last-digit entry gate.
    // Keep its original initialization, prediction/recovery ladder, and after-purchase money management.
    const namespace = documentXml.documentElement.namespaceURI || 'https://developers.google.com/blockly/xml';
    const make = (tag: string, attrs: Record<string, string> = {}, textValue?: string) => {
        const element = documentXml.createElementNS(namespace, tag);
        Object.entries(attrs).forEach(([key, value]) => element.setAttribute(key, value));
        if (textValue !== undefined) element.textContent = textValue;
        return element;
    };
    const beforePurchase = Array.from(documentXml.getElementsByTagName('statement')).find(item => item.getAttribute('name') === 'BEFOREPURCHASE_STACK');
    if (!beforePurchase) throw new Error('The NEXUS U8 template is missing its before-purchase entry stack.');
    while (beforePurchase.firstChild) beforePurchase.removeChild(beforePurchase.firstChild);
    const entryDigit = side === 'OVER' ? 2 : 4;
    const entryIf = make('block', { type: 'controls_if', id: 'luxen_wizard_entry_gate' });
    const condition = make('value', { name: 'IF0' });
    const compare = make('block', { type: 'logic_compare', id: 'luxen_wizard_entry_compare' });
    compare.appendChild(make('field', { name: 'OP' }, 'EQ'));
    const left = make('value', { name: 'A' });
    left.appendChild(make('block', { type: 'last_digit', id: 'luxen_wizard_live_last_digit' }));
    const right = make('value', { name: 'B' });
    const number = make('block', { type: 'math_number', id: 'luxen_wizard_entry_number' });
    number.appendChild(make('field', { name: 'NUM' }, String(entryDigit)));
    right.appendChild(number);
    compare.appendChild(left);
    compare.appendChild(right);
    condition.appendChild(compare);
    entryIf.appendChild(condition);
    const purchaseStatement = make('statement', { name: 'DO0' });
    const purchase = make('block', { type: 'purchase', id: 'luxen_wizard_entry_purchase' });
    purchase.appendChild(make('field', { name: 'PURCHASE_LIST' }, side === 'OVER' ? 'DIGITOVER' : 'DIGITUNDER'));
    purchaseStatement.appendChild(purchase);
    entryIf.appendChild(purchaseStatement);
    beforePurchase.appendChild(entryIf);

    return new XMLSerializer().serializeToString(documentXml);
};

const errorMessage = (error: any) =>
    typeof error?.message === 'string' ? error.message : typeof error?.error?.message === 'string' ? error.error.message : 'Market scan failed.';

const PremiumWizardBots = observer(({ onConfigureAndRun }: { onConfigureAndRun: (xml: string, botName: string) => void }) => {
    const { connectionStatus, isAuthorized, activeLoginid } = useApiBase();
    const [activeWizard, setActiveWizard] = useState<WizardSide | null>(null);
    const [configs, setConfigs] = useState<Record<WizardSide, BotConfig>>(DEFAULT_CONFIG);
    const [scannerStatus, setScannerStatus] = useState('READY · WAITING FOR EXECUTE');
    const [scanLog, setScanLog] = useState<string[]>([]);
    const [error, setError] = useState('');
    const [isScanning, setIsScanning] = useState(false);
    const [candidate, setCandidate] = useState<Market | null>(null);
    const [lastFit, setLastFit] = useState<{ recent: number; previous: number; samples: number } | null>(null);

    const connected = connectionStatus === CONNECTION_STATUS.OPENED && Boolean(api_base.api);
    const selectedStrategy = useMemo(() => activeWizard ? STRATEGIES[activeWizard].find(item => String(item.primary) === configs[activeWizard].strategy) || STRATEGIES[activeWizard][1] : null, [activeWizard, configs]);

    const updateConfig = (side: WizardSide, patch: Partial<BotConfig>) => {
        setConfigs(current => ({ ...current, [side]: { ...current[side], ...patch } }));
    };

    const addLog = (message: string) => setScanLog(current => [new Date().toLocaleTimeString([], { hour12: false }) + '  ' + message, ...current].slice(0, 8));

    const executeWizard = useCallback(async () => {
        if (!activeWizard) return;
        if (!connected || !isAuthorized || !api_base.api) {
            setError('Connect and authorize your Deriv account before executing a Wizard bot.');
            return;
        }
        const config = configs[activeWizard];
        const numeric = [config.stake, config.martingale, config.takeProfit, config.stopLoss].map(Number);
        if (numeric.some(value => !Number.isFinite(value) || value <= 0) || numeric[0] < 0.35 || numeric[1] < 1 || numeric[1] > 5) {
            setError('Enter positive stake, martingale, take-profit and stop-loss values. Martingale multiplier must be between 1 and 5.');
            return;
        }
        setIsScanning(true);
        setError('');
        setCandidate(null);
        setLastFit(null);
        setScannerStatus('FETCHING ALL VOLATILITY + JUMP MARKETS');
        setScanLog([]);
        try {
            const api = api_base.api;
            const marketResponse: any = await api.send({ active_symbols: 'brief' });
            if (marketResponse?.error) throw new Error(marketResponse.error.message);
            const markets: Market[] = (marketResponse?.active_symbols || [])
                .filter((item: any) => /volatility|jump/i.test(String(item.display_name || item.submarket || item.market || '')) || /^(R_\d+|1HZ\d+V)$/.test(String(item.symbol || '')))
                .map((item: any) => ({ symbol: String(item.symbol), name: String(item.display_name || item.symbol), market: String(item.market || 'synthetic_index'), submarket: String(item.submarket || 'random_index') }))
                .filter((item: Market) => item.symbol);
            const unique = Array.from(new Map<string, Market>(markets.map(item => [item.symbol, item] as [string, Market])).values());
            if (!unique.length) throw new Error('Deriv did not return any supported Volatility or Jump indices.');
            addLog('Loaded ' + unique.length + ' Volatility / Jump instruments.');

            const digits = activeWizard === 'OVER' ? [0, 1, 2] : [7, 8, 9];
            const sampleSize = activeWizard === 'OVER' ? 100 : 20;
            const eligible: { market: Market; recent: number; previous: number; decline: number }[] = [];
            for (let index = 0; index < unique.length; index += 4) {
                const batch = unique.slice(index, index + 4);
                const batchNumber = Math.floor(index / 4) + 1;
                const totalBatches = Math.ceil(unique.length / 4);
                setScannerStatus('SCANNING MARKETS · BATCH ' + batchNumber + ' / ' + totalBatches);
                addLog('Scanning ' + batch.map(market => market.name).join(', ') + '.');
                const results = await Promise.all(batch.map(async market => {
                    try {
                        const response: any = await api.send({ ticks_history: market.symbol, count: sampleSize, end: 'latest', style: 'ticks' });
                        if (response?.error) throw new Error(response.error.message);
                        const ticks = getTicks(response?.history, Number(response?.pip_size ?? 2));
                        if (ticks.length < sampleSize) return null;
                        const half = Math.floor(ticks.length / 2);
                        const previousTicks = ticks.slice(0, half);
                        const recentTicks = ticks.slice(-half);
                        const previous = pct(previousTicks, digits);
                        const recent = pct(recentTicks, digits);
                        const individualPass = digits.every(digit => pct(ticks, [digit]) < 10);
                        if (individualPass && recent < previous) return { market, recent, previous, decline: previous - recent };
                        return null;
                    } catch (scanError) {
                        addLog(market.name + ' · ' + errorMessage(scanError));
                        return null;
                    }
                }));
                eligible.push(...results.filter(Boolean) as { market: Market; recent: number; previous: number; decline: number }[]);
            }

            eligible.sort((a, b) => b.decline - a.decline || a.recent - b.recent);
            if (!eligible.length) {
                setScannerStatus('NO MARKET MATCHED ALL FILTERS');
                setError(activeWizard === 'OVER'
                    ? 'No market met the Over filter: digits 0, 1 and 2 each below 10% in the latest 100 ticks, with their combined frequency decreasing in the latest half.'
                    : 'No market met the Under filter: digits 7, 8 and 9 each below 10% in the latest 20 ticks, with their combined frequency decreasing in the latest half.');
                addLog('No instrument passed every configured scan condition. No bot was started.');
                return;
            }

            const best = eligible[0];
            setCandidate(best.market);
            setLastFit({ recent: best.recent, previous: best.previous, samples: sampleSize });
            setScannerStatus('QUALIFIED · CONFIGURING NEXUS U8');
            addLog('Best fit: ' + best.market.name + ' · group frequency ' + best.recent.toFixed(1) + '% vs ' + best.previous.toFixed(1) + '% previous window.');
            const templateResponse = await fetch('/free-bots/luxen-pro-nexus-u8.xml');
            if (!templateResponse.ok) throw new Error('Could not load the original LUXEN PRO NEXUS U8 Blockly template.');
            const template = await templateResponse.text();
            const configuredXml = buildConfiguredXml(template, best.market, activeWizard, config);
            const strategy = STRATEGIES[activeWizard].find(item => String(item.primary) === config.strategy) || STRATEGIES[activeWizard][1];
            const botName = activeWizard === 'OVER' ? 'OVER WIZARD AI · ' + strategy.label : 'UNDER WIZARD AI · ' + strategy.label;
            const accountType = String(activeLoginid || '').startsWith('CR') ? 'REAL' : 'DEMO / UNVERIFIED';
            if (!window.confirm('Market qualified: ' + best.market.name + '\n' + botName + '\nStake: ' + config.stake + ' · Martingale: x' + config.martingale + '\nTake profit: ' + config.takeProfit + ' · Stop loss: ' + config.stopLoss + '\nAccount: ' + accountType + '\n\nLoad the configured U8 bot into Bot Builder and press Run automatically?')) {
                setScannerStatus('CONFIGURED · EXECUTION CANCELLED');
                addLog('User cancelled before the bot was loaded. No trade started.');
                return;
            }
            setScannerStatus('LOADING CONFIGURED BOT · STARTING');
            onConfigureAndRun(configuredXml, botName);
        } catch (scanError) {
            setScannerStatus('SCAN / CONFIGURATION ERROR');
            setError(errorMessage(scanError));
            addLog(errorMessage(scanError));
        } finally {
            setIsScanning(false);
        }
    }, [activeWizard, connected, configs, activeLoginid, onConfigureAndRun]);

    return (
        <section className='luxen-module-page luxen-wizard-page' aria-labelledby='wizard-title'>
            <div className='luxen-module-heading'>
                <div><span className='luxen-eyebrow'>MEMBERSHIP STRATEGY ENGINE · DERIV LIVE SCAN</span><h1 id='wizard-title'>Premium AI Wizard Bots</h1><p>Choose an Over or Under wizard, configure its recovery plan, then scan every available Volatility and Jump index before the original NEXUS U8 Blockly template is loaded.</p></div>
                <span className={'luxen-module-status ' + (connected ? 'is-live' : '')}><i /> {connected ? (isAuthorized ? 'DERIV AUTHORIZED' : 'DERIV CONNECTED') : 'DERIV DISCONNECTED'}</span>
            </div>

            <div className='luxen-wizard-cards'>
                {(['OVER', 'UNDER'] as WizardSide[]).map(side => (
                    <article className={'luxen-wizard-card luxen-wizard-card--' + side.toLowerCase()} key={side}>
                        <div className='luxen-wizard-card-top'><span className='luxen-wizard-icon'>{side === 'OVER' ? '↗' : '↘'}</span><span className='luxen-wizard-tag'>AI MARKET SCANNER</span></div>
                        <span className='luxen-wizard-kicker'>LUXEN PRO · NEXUS U8 TEMPLATE</span>
                        <h2>{side === 'OVER' ? 'OVER WIZARD AI' : 'UNDER WIZARD AI'}</h2>
                        <p>{side === 'OVER' ? 'Find indices where digits 0, 1 and 2 are individually below 10% and their combined frequency is falling.' : 'Find indices where digits 7, 8 and 9 are individually below 10% and their combined frequency is falling.'}</p>
                        <div className='luxen-wizard-stats'><span>SCAN WINDOW <b>{side === 'OVER' ? '100 TICKS' : '20 TICKS'}</b></span><span>CONTRACT <b>{side === 'OVER' ? 'DIGIT OVER' : 'DIGIT UNDER'}</b></span></div>
                        <button type='button' className='luxen-wizard-configure' onClick={() => { setActiveWizard(side); setError(''); setScannerStatus('READY · WAITING FOR EXECUTE'); }}>Configure {side === 'OVER' ? 'Over' : 'Under'} Wizard <span>↗</span></button>
                    </article>
                ))}
            </div>

            <div className='luxen-wizard-console'>
                <div className='luxen-wizard-console-head'><div><span className='luxen-eyebrow'>SCAN & EXECUTION CONSOLE</span><h2>Market qualification engine</h2></div><span className='luxen-wizard-state'><i /> {scannerStatus}</span></div>
                <div className='luxen-wizard-console-grid'>
                    <div><small>DERIV ACCOUNT</small><strong>{activeLoginid || 'Not connected'}</strong></div>
                    <div><small>QUALIFIED INSTRUMENT</small><strong>{candidate?.name || 'Awaiting scan'}</strong></div>
                    <div><small>GROUP FREQUENCY</small><strong>{lastFit ? lastFit.recent.toFixed(1) + '% latest / ' + lastFit.previous.toFixed(1) + '% previous' : '—'}</strong></div>
                    <div><small>SCAN WINDOW</small><strong>{lastFit ? lastFit.samples + ' ticks' : '—'}</strong></div>
                </div>
                {scanLog.length > 0 && <div className='luxen-wizard-log'>{scanLog.map((line, index) => <p key={index}>{line}</p>)}</div>}
                {error && <div className='luxen-wizard-error' role='alert'>{error}</div>}
            </div>

            {activeWizard && selectedStrategy && (
                <div className='luxen-wizard-modal-backdrop' role='presentation' onMouseDown={event => { if (event.target === event.currentTarget && !isScanning) setActiveWizard(null); }}>
                    <section className='luxen-wizard-modal' role='dialog' aria-modal='true' aria-labelledby='luxen-wizard-dialog-title'>
                        <div className='luxen-wizard-modal-head'><div><span className='luxen-eyebrow'>BOT CONFIGURATION PROMPT</span><h2 id='luxen-wizard-dialog-title'>{activeWizard === 'OVER' ? 'OVER WIZARD AI' : 'UNDER WIZARD AI'}</h2><p>Set the entry contract, recovery contract and risk controls before scanning.</p></div><button type='button' aria-label='Close configuration' disabled={isScanning} onClick={() => setActiveWizard(null)}>×</button></div>
                        <label>Prediction & recovery pattern<select value={configs[activeWizard].strategy} onChange={event => updateConfig(activeWizard, { strategy: event.target.value })}>{STRATEGIES[activeWizard].map(item => <option value={item.primary} key={item.primary}>{item.label}</option>)}</select></label>
                        <div className='luxen-wizard-input-grid'>
                            <label>Initial stake<input type='number' min='0.35' step='0.01' value={configs[activeWizard].stake} onChange={event => updateConfig(activeWizard, { stake: event.target.value })} /></label>
                            <label>Martingale multiplier<input type='number' min='1' max='5' step='0.1' value={configs[activeWizard].martingale} onChange={event => updateConfig(activeWizard, { martingale: event.target.value })} /></label>
                            <label>Take profit<input type='number' min='0.01' step='0.01' value={configs[activeWizard].takeProfit} onChange={event => updateConfig(activeWizard, { takeProfit: event.target.value })} /></label>
                            <label>Stop loss<input type='number' min='0.01' step='0.01' value={configs[activeWizard].stopLoss} onChange={event => updateConfig(activeWizard, { stopLoss: event.target.value })} /></label>
                        </div>
                        <div className='luxen-wizard-rule-note'><b>Entry setup:</b> {activeWizard === 'OVER' ? 'Wait for last digit 2 → Digit Over ' + selectedStrategy.primary + ' · recovery Over ' + selectedStrategy.recovery + ' · 3 ticks' : 'Wait for last digit 4 → Digit Under ' + selectedStrategy.primary + ' · recovery Under ' + selectedStrategy.recovery + ' · 3 ticks'}. The bot is configured from the original U8 XML, not a blank replacement.</div>
                        <button type='button' className='luxen-wizard-execute' disabled={isScanning || !connected || !isAuthorized} onClick={() => void executeWizard()}>{isScanning ? 'SCANNING ALL MARKETS…' : 'EXECUTE · SCAN & RUN BOT'}</button>
                        {!connected && <small className='luxen-wizard-connect-hint'>Authorize your Deriv account before executing a Wizard bot.</small>}
                    </section>
                </div>
            )}
            <div className='luxen-module-note'><span className='luxen-note-mark'>i</span><p>The scanner uses observed tick frequencies, not a predictive AI model or a probability of profit. It will not start the bot unless a market passes every filter and you confirm the selected account. Test on a Deriv demo account first.</p></div>
        </section>
    );
});

export default PremiumWizardBots;
