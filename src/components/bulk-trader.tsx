import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import { api_base } from '@/external/bot-skeleton';
import { CONNECTION_STATUS } from '@/external/bot-skeleton/services/api/observables/connection-status-stream';
import { useApiBase } from '@/hooks/useApiBase';
import { useStore } from '@/hooks/useStore';
import './bulk-trader.scss';

type ContractMode = 'OVER' | 'UNDER' | 'MATCH' | 'DIFFERS' | 'EVEN' | 'ODD';
type Market = { symbol: string; name: string };
type Tick = { quote: number; digit: number; epoch: number };
type ScanPick = { market: Market; prediction: number | 'EVEN' | 'ODD'; confidence: number; samples: number; updated: number };

const CONFIG_KEY = 'luxen-bulk-trader-config-v1';
const DEFAULT_CONFIG = {
    contractType: 'OVER' as ContractMode,
    selectedSymbol: '1HZ100V',
    prediction: 2,
    baseStake: '1',
    multiplier: '2',
    lossCap: '5',
    tradeCount: '10',
    takeProfit: '10',
    stopLoss: '20',
    sampleSize: 250,
    autoLock: true,
};

const safeConfig = () => {
    if (typeof window === 'undefined') return DEFAULT_CONFIG;
    try {
        const saved = JSON.parse(window.localStorage.getItem(CONFIG_KEY) || '{}');
        const contractTypes: ContractMode[] = ['OVER', 'UNDER', 'MATCH', 'DIFFERS', 'EVEN', 'ODD'];
        return {
            ...DEFAULT_CONFIG,
            ...saved,
            contractType: contractTypes.includes(saved.contractType) ? saved.contractType : DEFAULT_CONFIG.contractType,
            sampleSize: [100, 250, 500, 1000].includes(Number(saved.sampleSize)) ? Number(saved.sampleSize) : DEFAULT_CONFIG.sampleSize,
            autoLock: typeof saved.autoLock === 'boolean' ? saved.autoLock : DEFAULT_CONFIG.autoLock,
        };
    } catch {
        return DEFAULT_CONFIG;
    }
};

const digitFromQuote = (quote: number, pipSize = 2) => {
    const fixed = Number(quote).toFixed(Math.max(0, Math.min(8, pipSize)));
    return Number(fixed.replace('.', '').replace('-', '').slice(-1));
};

const getTicks = (history: any, pipSize = 2): Tick[] => {
    if (!history?.prices || !history?.times) return [];
    return history.prices.map((price: number, index: number) => ({
        quote: Number(price),
        epoch: Number(history.times[index]),
        digit: digitFromQuote(Number(price), pipSize),
    })).filter((tick: Tick) => Number.isFinite(tick.quote) && Number.isFinite(tick.epoch));
};

const getBestPick = (market: Market, ticks: Tick[], mode: ContractMode): ScanPick | null => {
    if (!ticks.length) return null;
    const total = ticks.length;
    const count = (predicate: (digit: number) => boolean) => ticks.reduce((sum, tick) => sum + (predicate(tick.digit) ? 1 : 0), 0);
    const candidates: { prediction: number | 'EVEN' | 'ODD'; count: number }[] = [];
    if (mode === 'OVER') {
        for (let barrier = 0; barrier <= 8; barrier++) candidates.push({ prediction: barrier, count: count(digit => digit > barrier) });
    } else if (mode === 'UNDER') {
        for (let barrier = 1; barrier <= 9; barrier++) candidates.push({ prediction: barrier, count: count(digit => digit < barrier) });
    } else if (mode === 'MATCH') {
        for (let digit = 0; digit <= 9; digit++) candidates.push({ prediction: digit, count: count(value => value === digit) });
    } else if (mode === 'DIFFERS') {
        for (let digit = 0; digit <= 9; digit++) candidates.push({ prediction: digit, count: count(value => value !== digit) });
    } else {
        candidates.push({ prediction: 'EVEN', count: count(digit => digit % 2 === 0) });
        candidates.push({ prediction: 'ODD', count: count(digit => digit % 2 === 1) });
    }
    candidates.sort((a, b) => b.count - a.count || String(a.prediction).localeCompare(String(b.prediction)));
    return { market, prediction: candidates[0].prediction, confidence: candidates[0].count / total * 100, samples: total, updated: Date.now() };
};

const errorText = (error: any, fallback: string) =>
    typeof error?.message === 'string' ? error.message : typeof error?.error?.message === 'string' ? error.error.message : fallback;

const BulkTrader = observer(() => {
    const { client } = useStore();
    const { connectionStatus, isAuthorized, activeLoginid } = useApiBase();
    const [config, setConfig] = useState(safeConfig);
    const [availableMarkets, setAvailableMarkets] = useState<Market[]>([]);
    const [scanResults, setScanResults] = useState<ScanPick[]>([]);
    const [selectedTicks, setSelectedTicks] = useState<Tick[]>([]);
    const [scannerState, setScannerState] = useState('WAITING FOR DERIV');
    const [scannerError, setScannerError] = useState('');
    const [scanLog, setScanLog] = useState<string[]>(['Scanner initialized · waiting for Deriv session']);
    const [isScanning, setIsScanning] = useState(true);
    const [lastScanAt, setLastScanAt] = useState<number | null>(null);
    const [scanCycle, setScanCycle] = useState(0);
    const [isExecuting, setIsExecuting] = useState(false);
    const [executionStatus, setExecutionStatus] = useState('ORDER ENGINE STANDBY');
    const [dispatchCount, setDispatchCount] = useState(0);
    const [wins, setWins] = useState(0);
    const [losses, setLosses] = useState(0);
    const [winLossStreak, setWinLossStreak] = useState('—');
    const [martingaleStep, setMartingaleStep] = useState(0);
    const [currentStake, setCurrentStake] = useState(0);
    const [netProfit, setNetProfit] = useState(0);
    const [orderLatency, setOrderLatency] = useState<number | null>(null);
    const [dispatchLog, setDispatchLog] = useState<string[]>([]);
    const stopRequested = useRef(false);

    const updateConfig = (patch: Partial<typeof DEFAULT_CONFIG>) => setConfig(current => ({ ...current, ...patch }));
    const isConnected = connectionStatus === CONNECTION_STATUS.OPENED && Boolean(api_base.api);
    const selectedMarket = availableMarkets.find(market => market.symbol === config.selectedSymbol) ||
        scanResults.find(result => result.market.symbol === config.selectedSymbol)?.market ||
        { symbol: config.selectedSymbol, name: config.selectedSymbol };

    useEffect(() => {
        try { window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config)); } catch { /* storage may be disabled */ }
    }, [config]);

    const addDispatchLog = useCallback((message: string) => {
        setDispatchLog(previous => [new Date().toLocaleTimeString([], { hour12: false }) + '  ' + message, ...previous].slice(0, 10));
    }, []);

    const addLog = useCallback((message: string) => {
        setScanLog(previous => [new Date().toLocaleTimeString([], { hour12: false }) + '  ' + message, ...previous].slice(0, 8));
    }, []);

    useEffect(() => {
        const api = api_base.api;
        if (!isConnected || !api) {
            setAvailableMarkets([]);
            setScannerState('WAITING FOR DERIV');
            return;
        }
        let mounted = true;
        setScannerState('LOADING VOLATILITY MARKETS');
        api.send({ active_symbols: 'brief' }).then((response: any) => {
            if (!mounted) return;
            if (response?.error) throw new Error(response.error.message || 'Active markets request failed');
            const markets = (response?.active_symbols || [])
                .filter((item: any) => /volatility/i.test(String(item.display_name || item.submarket || '')) ||
                    /^(R_\d+|1HZ\d+V)$/.test(String(item.symbol || '')))
                .map((item: any) => ({ symbol: String(item.symbol), name: String(item.display_name || item.symbol) }))
                .filter((item: Market) => item.symbol);
            const unique = Array.from(new Map(markets.map((market: Market) => [market.symbol, market])).values()) as Market[];
            setAvailableMarkets(unique);
            setScannerState(unique.length ? 'LIVE MARKET LIST READY' : 'NO VOLATILITY INDICES RETURNED');
            addLog('Deriv returned ' + unique.length + ' volatility indices');
        }).catch((error: any) => {
            if (mounted) {
                setScannerState('MARKET LIST ERROR');
                setScannerError(errorText(error, 'Unable to load Deriv markets'));
                addLog('Market list error · ' + errorText(error, 'request failed'));
            }
        });
        return () => { mounted = false; };
    }, [isConnected, addLog]);

    const scanMarkets = useCallback(async () => {
        const api = api_base.api;
        if (!isConnected || !api || !availableMarkets.length) return;
        setScannerState('SCANNING LIVE TICK HISTORY');
        setScannerError('');
        const results: ScanPick[] = [];
        for (let index = 0; index < availableMarkets.length; index += 4) {
            const batch = availableMarkets.slice(index, index + 4);
            const batchResults = await Promise.all(batch.map(async market => {
                try {
                    const response: any = await api.send({
                        ticks_history: market.symbol,
                        count: config.sampleSize,
                        end: 'latest',
                        style: 'ticks',
                    });
                    if (response?.error) throw new Error(response.error.message || 'Tick history request failed');
                    const ticks = getTicks(response?.history, Number(response?.pip_size ?? 2));
                    if (!ticks.length) throw new Error('No tick history returned');
                    return getBestPick(market, ticks, config.contractType);
                } catch (error) {
                    addLog(market.name + ' · ' + errorText(error, 'scan failed'));
                    return null;
                }
            }));
            results.push(...batchResults.filter((item): item is ScanPick => Boolean(item)));
        }
        const ranked = results.sort((a, b) => b.confidence - a.confidence);
        setScanResults(ranked);
        setLastScanAt(Date.now());
        setScannerState(ranked.length ? 'SCAN COMPLETE · LIVE DATA' : 'SCAN FAILED');
        if (ranked.length) {
            const best = ranked[0];
            if (config.autoLock) {
                setConfig(current => ({ ...current, selectedSymbol: best.market.symbol, prediction: typeof best.prediction === 'number' ? best.prediction : current.prediction }));
            }
            addLog('Best observed fit · ' + best.market.name + ' · ' + String(best.prediction) + ' · ' + best.confidence.toFixed(1) + '% empirical frequency');
        } else {
            setScannerError('No volatility market returned usable tick history.');
            addLog('Scan completed without usable tick history');
        }
        setScanCycle(value => value + 1);
    }, [isConnected, availableMarkets, config.sampleSize, config.contractType, config.autoLock, addLog]);

    useEffect(() => {
        if (!isConnected || !isScanning || !availableMarkets.length) return;
        let cancelled = false;
        const run = async () => {
            if (cancelled) return;
            await scanMarkets();
        };
        void run();
        const interval = window.setInterval(() => { if (!cancelled) void run(); }, 45000);
        return () => { cancelled = true; window.clearInterval(interval); };
    }, [isConnected, isScanning, availableMarkets, scanMarkets]);

    useEffect(() => {
        const api = api_base.api;
        if (!isConnected || !api || !selectedMarket.symbol) {
            setSelectedTicks([]);
            return;
        }
        let mounted = true;
        let subscriptionId: string | undefined;
        setSelectedTicks([]);
        const messageSubscription = api.onMessage().subscribe(({ data }: any) => {
            if (!mounted || data?.msg_type !== 'tick' || data?.tick?.symbol !== selectedMarket.symbol) return;
            const tick = data.tick;
            const quote = Number(tick.quote);
            const epoch = Number(tick.epoch);
            if (!Number.isFinite(quote) || !Number.isFinite(epoch)) return;
            setSelectedTicks(previous => [...previous, { quote, epoch, digit: digitFromQuote(quote, Number(tick.pip_size ?? 2)) }].slice(-30));
        });
        api.send({ ticks_history: selectedMarket.symbol, count: 30, end: 'latest', style: 'ticks', subscribe: 1 }).then((response: any) => {
            if (!mounted) {
                if (response?.subscription?.id) api.send({ forget: response.subscription.id }).catch(() => undefined);
                return;
            }
            if (response?.error) throw new Error(response.error.message || 'Selected tick feed failed');
            setSelectedTicks(getTicks(response?.history, Number(response?.pip_size ?? 2)).slice(-30));
            subscriptionId = response?.subscription?.id;
        }).catch((error: any) => {
            if (mounted) {
                setScannerError(errorText(error, 'Selected tick feed failed'));
                addLog('Selected tick feed · ' + errorText(error, 'connection error'));
            }
        });
        return () => {
            mounted = false;
            messageSubscription?.unsubscribe?.();
            if (subscriptionId) api.send({ forget: subscriptionId }).catch(() => undefined);
        };
    }, [isConnected, selectedMarket.symbol, addLog]);

    const bestPick = scanResults[0];
    const latestTick = selectedTicks[selectedTicks.length - 1];
    const predictionLabel = bestPick && bestPick.market.symbol === config.selectedSymbol
        ? String(bestPick.prediction)
        : String(config.prediction);
    const connectionLabel = isConnected ? (isAuthorized ? 'ACCOUNT AUTHORIZED' : 'DERIV CONNECTED · LOGIN REQUIRED') : 'OFFLINE';
    const contractLabel = config.contractType === 'OVER' ? 'DIGIT OVER' : config.contractType === 'UNDER' ? 'DIGIT UNDER' :
        config.contractType === 'MATCH' ? 'MATCHES' : config.contractType === 'DIFFERS' ? 'DIFFERS' :
            config.contractType === 'EVEN' ? 'EVEN' : 'ODD';

    const tickDigits = useMemo(() => selectedTicks.slice(-12).reverse(), [selectedTicks]);

    const waitForSettlement = (api: any, contractId: string | number) => new Promise<any>((resolve, reject) => {
        let subscriptionId: string | undefined;
        let settled = false;
        let timer: number;
        const messageSubscription = api.onMessage().subscribe(({ data }: any) => {
            const contract = data?.proposal_open_contract;
            if (data?.msg_type === 'proposal_open_contract' &&
                String(contract?.contract_id) === String(contractId) && contract?.is_sold) finish(contract);
        });
        const cleanup = () => {
            window.clearTimeout(timer);
            messageSubscription?.unsubscribe?.();
            if (subscriptionId) api.send({ forget: subscriptionId }).catch(() => undefined);
        };
        const finish = (contract: any) => {
            if (settled) return;
            settled = true;
            cleanup();
            resolve(contract);
        };
        timer = window.setTimeout(() => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(new Error('Settlement update timed out. Trading has been halted to avoid duplicate orders.'));
        }, 45000);
        api.send({ proposal_open_contract: 1, contract_id: contractId, subscribe: 1 }).then((response: any) => {
            if (response?.error) throw new Error(response.error.message || 'Unable to monitor contract settlement');
            subscriptionId = response?.subscription?.id;
            const contract = response?.proposal_open_contract;
            if (contract?.is_sold) finish(contract);
        }).catch((error: any) => {
            if (settled) return;
            settled = true;
            cleanup();
            reject(error);
        });
    });

    const startBulkExecution = async () => {
        const api = api_base.api;
        if (isExecuting) return;
        if (!isConnected || !isAuthorized || !api || !client?.currency || !activeLoginid) {
            setExecutionStatus('DERIV LOGIN REQUIRED');
            addDispatchLog('Blocked · authorize a Deriv account before trading');
            return;
        }
        const base = Number(config.baseStake);
        const multiplier = Number(config.multiplier);
        const cap = Number(config.lossCap);
        const totalTrades = Number(config.tradeCount);
        const takeProfit = Number(config.takeProfit);
        const stopLoss = Number(config.stopLoss);
        if (!Number.isFinite(base) || base <= 0 || !Number.isFinite(multiplier) || multiplier < 1 || multiplier > 3 ||
            !Number.isInteger(cap) || cap < 0 || cap > 5 || !Number.isInteger(totalTrades) ||
            totalTrades < 1 || totalTrades > 100 || !Number.isFinite(takeProfit) || takeProfit < 0 ||
            !Number.isFinite(stopLoss) || stopLoss < 0 || (!takeProfit && !stopLoss)) {
            setExecutionStatus('INVALID RISK CONFIGURATION');
            addDispatchLog('Blocked · check stake, multiplier, 0–5 loss cap, 1–100 trade count and at least one TP/SL limit');
            return;
        }
        const market = config.autoLock && bestPick ? bestPick.market : selectedMarket;
        const prediction = config.autoLock && bestPick?.market.symbol === market.symbol ? bestPick.prediction : config.prediction;
        const contractType = ({ OVER: 'DIGITOVER', UNDER: 'DIGITUNDER', MATCH: 'DIGITMATCH', DIFFERS: 'DIGITDIFF', EVEN: 'DIGITEVEN', ODD: 'DIGITODD' } as Record<ContractMode, string>)[config.contractType];
        if (!market?.symbol || (config.autoLock && !bestPick)) {
            setExecutionStatus('WAITING FOR SCANNER CANDIDATE');
            addDispatchLog('Blocked · wait for a valid auto-lock scan candidate');
            return;
        }
        const barrierRequired = ['OVER', 'UNDER', 'MATCH', 'DIFFERS'].includes(config.contractType);
        if (barrierRequired && (typeof prediction !== 'number' || prediction < 0 || prediction > 9)) {
            setExecutionStatus('INVALID PREDICTION');
            addDispatchLog('Blocked · selected contract requires a digit barrier from 0 to 9');
            return;
        }
        const maximumStake = base * Math.pow(multiplier, cap);
        const accepted = window.confirm(
            'START BULK EXECUTION?\n\nAccount: ' + activeLoginid +
            '\nMarket: ' + market.name +
            '\nContract: ' + contractType + (barrierRequired ? ' · Barrier ' + prediction : '') +
            '\nTrades: ' + totalTrades + ' maximum · 1 tick each' +
            '\nBase stake: ' + base + ' ' + client.currency +
            '\nMaximum stake after loss steps: ' + maximumStake.toFixed(2) + ' ' + client.currency +
            '\nTP: ' + takeProfit + ' · SL: ' + stopLoss + ' ' + client.currency +
            '\n\nThis will place Deriv orders on the active account (demo or real, as currently selected). Continue?'
        );
        if (!accepted) return;

        stopRequested.current = false;
        setIsExecuting(true);
        setExecutionStatus('BULK EXECUTION RUNNING');
        setDispatchCount(0);
        setWins(0);
        setLosses(0);
        setWinLossStreak('—');
        setMartingaleStep(0);
        setCurrentStake(base);
        setNetProfit(0);
        setDispatchLog([]);
        addDispatchLog('Execution started · ' + activeLoginid + ' · ' + market.symbol);
        let step = 0;
        let profitTotal = 0;
        let winTotal = 0;
        let lossTotal = 0;
        let streakType = '';
        let streakCount = 0;
        let completed = 0;
        try {
            for (let index = 0; index < totalTrades; index++) {
                if (stopRequested.current) break;
                if ((takeProfit > 0 && profitTotal >= takeProfit) || (stopLoss > 0 && profitTotal <= -stopLoss)) {
                    addDispatchLog('Risk target reached · net ' + profitTotal.toFixed(2) + ' ' + client.currency);
                    break;
                }
                const stake = base * Math.pow(multiplier, step);
                setCurrentStake(stake);
                setMartingaleStep(step);
                const startedAt = Date.now();
                const proposalResponse: any = await api.send({
                    proposal: 1,
                    amount: stake,
                    basis: 'stake',
                    contract_type: contractType,
                    currency: client.currency,
                    duration: 1,
                    duration_unit: 't',
                    underlying_symbol: market.symbol,
                    ...(barrierRequired ? { barrier: String(prediction) } : {}),
                });
                if (proposalResponse?.error) throw new Error(proposalResponse.error.message || 'Deriv proposal request failed');
                const proposal = proposalResponse?.proposal;
                if (!proposal?.id || !Number.isFinite(Number(proposal.ask_price))) throw new Error('Deriv returned an invalid proposal');
                if (stopRequested.current) { addDispatchLog('Stopped before purchase · quote was not bought'); break; }
                const buyResponse: any = await api.send({ buy: proposal.id, price: Number(proposal.ask_price) });
                if (buyResponse?.error) throw new Error(buyResponse.error.message || 'Deriv rejected the contract purchase');
                const contractId = buyResponse?.buy?.contract_id;
                if (typeof contractId !== 'string' && typeof contractId !== 'number') throw new Error('Deriv did not confirm a contract ID');
                const rtt = Date.now() - startedAt;
                setOrderLatency(rtt);
                completed += 1;
                setDispatchCount(completed);
                addDispatchLog('Dispatched #' + completed + ' · ' + market.symbol + ' · contract ' + contractId + ' · ' + rtt + 'ms');
                const settlement = await waitForSettlement(api, contractId);
                const tradeProfit = Number(settlement?.profit);
                if (!Number.isFinite(tradeProfit)) throw new Error('Deriv settlement did not include a valid profit value');
                profitTotal += tradeProfit;
                setNetProfit(profitTotal);
                if (tradeProfit >= 0) {
                    winTotal += 1;
                    setWins(winTotal);
                    streakCount = streakType === 'W' ? streakCount + 1 : 1;
                    streakType = 'W';
                    setWinLossStreak('W' + streakCount);
                    step = 0;
                    setMartingaleStep(0);
                    addDispatchLog('WIN · +' + tradeProfit.toFixed(2) + ' ' + client.currency + ' · step reset');
                } else {
                    lossTotal += 1;
                    setLosses(lossTotal);
                    streakCount = streakType === 'L' ? streakCount + 1 : 1;
                    streakType = 'L';
                    setWinLossStreak('L' + streakCount);
                    if (step >= cap) {
                        addDispatchLog('Stopped · configured martingale loss cap reached');
                        break;
                    }
                    step += 1;
                    setMartingaleStep(step);
                    addDispatchLog('LOSS · ' + tradeProfit.toFixed(2) + ' ' + client.currency + ' · next step ' + step);
                }
                if ((takeProfit > 0 && profitTotal >= takeProfit) || (stopLoss > 0 && profitTotal <= -stopLoss)) {
                    addDispatchLog('Stopped · configured TP/SL threshold reached');
                    break;
                }
            }
            setExecutionStatus(stopRequested.current ? 'STOPPED BY USER' : 'EXECUTION CYCLE COMPLETE');
        } catch (error) {
            setExecutionStatus('EXECUTION HALTED · CHECK LOG');
            addDispatchLog('HALTED · ' + errorText(error, 'unexpected order error'));
        } finally {
            setIsExecuting(false);
            setCurrentStake(base * Math.pow(multiplier, Math.min(step, cap)));
            addDispatchLog('Cycle ended · ' + completed + ' dispatches · net ' + profitTotal.toFixed(2) + ' ' + client.currency);
        }
    };

    const stopBulkExecution = () => {
        stopRequested.current = true;
        setExecutionStatus('STOP REQUESTED · WAITING FOR OPEN CONTRACT');
        addDispatchLog('Stop requested · no additional contracts will be dispatched after current settlement');
    };

    return (
        <main className='luxen-bulk'>
            <div className='bulk-titlebar'>
                <div><span className='bulk-eyebrow'>LUXEN PRO EMPIRE · DERIV CONNECTED</span><h1>BULK TRADER</h1><p>Multi-market intelligence · live synthetic-index telemetry</p></div>
                <div className='bulk-title-meta'><span className={isConnected ? 'is-live' : 'is-offline'}><i />{connectionLabel}</span><b>{activeLoginid || 'NO ACTIVE LOGIN ID'}</b></div>
            </div>

            <section className='bulk-scanner bulk-panel'>
                <div className='bulk-panel-head'>
                    <div><span className='bulk-kicker'>AUTONOMOUS MARKET INTELLIGENCE</span><h2>AI AUTO-SCANNER <em>/// VOLATILITY RADAR</em></h2></div>
                    <div className='bulk-head-actions'><span className={isScanning && isConnected ? 'bulk-live-pill' : 'bulk-idle-pill'}><i />{isScanning ? 'SCANNER ACTIVE' : 'SCANNER PAUSED'}</span><button type='button' className={config.autoLock ? 'bulk-toggle active' : 'bulk-toggle'} onClick={() => updateConfig({ autoLock: !config.autoLock })}>{config.autoLock ? 'AUTO-LOCK · ON' : 'MANUAL OVERRIDE'}</button></div>
                </div>
                <div className='bulk-scanner-grid'>
                    <div className='bulk-lock-card'><small>BEST OBSERVED MARKET</small><strong>{bestPick?.market.name || 'AWAITING SCAN'}</strong><span>{bestPick ? 'LOCK CANDIDATE · ' + bestPick.market.symbol : 'NO CANDIDATE YET'}</span></div>
                    <div className='bulk-metric'><small>OPTIMAL PREDICTION / BARRIER</small><strong>{bestPick ? String(bestPick.prediction) : '—'}</strong><span>{contractLabel}</span></div>
                    <div className='bulk-metric'><small>EMPIRICAL FREQUENCY</small><strong>{bestPick ? bestPick.confidence.toFixed(1) + '%' : '—'}</strong><span>Observed sample · not win probability</span></div>
                    <div className='bulk-metric'><small>TICK WINDOW</small><strong>{bestPick ? bestPick.samples.toLocaleString() : config.sampleSize.toLocaleString()}</strong><span>Ticks per market</span></div>
                </div>
                <div className='bulk-scanner-foot'><span><i /> {scannerState}</span><span>{availableMarkets.length} VOLATILITY MARKETS</span><span>{lastScanAt ? 'LAST SCAN ' + new Date(lastScanAt).toLocaleTimeString([], { hour12: false }) : 'NO SCAN YET'}</span><label>WINDOW <select value={config.sampleSize} onChange={event => updateConfig({ sampleSize: Number(event.target.value) })}><option value={100}>100</option><option value={250}>250</option><option value={500}>500</option><option value={1000}>1,000</option></select></label><button type='button' onClick={() => setIsScanning(value => !value)}>{isScanning ? 'PAUSE SCAN' : 'RESUME SCAN'}</button><button type='button' onClick={() => void scanMarkets()}>SCAN NOW ↻</button></div>
                {scannerError && <p className='bulk-error'>{scannerError}</p>}
            </section>

            <div className='bulk-main-grid'>
                <section className='bulk-panel bulk-controls'>
                    <div className='bulk-panel-head'><div><span className='bulk-kicker'>TRADE CONFIGURATION</span><h2>CONTROL RAIL</h2></div><span className='bulk-telemetry-tag'>CONFIG SAVED LOCALLY</span></div>
                    <div className='bulk-form-grid'>
                        <label className='bulk-field bulk-wide'>INSTRUMENT<select value={config.selectedSymbol} onChange={event => updateConfig({ selectedSymbol: event.target.value, autoLock: false })}>{availableMarkets.map(market => <option key={market.symbol} value={market.symbol}>{market.name} · {market.symbol}</option>)}{!availableMarkets.some(market => market.symbol === config.selectedSymbol) && <option value={config.selectedSymbol}>{config.selectedSymbol}</option>}</select></label>
                        <label className='bulk-field'>CONTRACT TYPE<select value={config.contractType} onChange={event => updateConfig({ contractType: event.target.value as ContractMode })}><option value='OVER'>Over</option><option value='UNDER'>Under</option><option value='MATCH'>Matches</option><option value='DIFFERS'>Differs</option><option value='EVEN'>Even</option><option value='ODD'>Odd</option></select></label>
                        <label className='bulk-field'>PREDICTION / BARRIER<input type='number' min='0' max='9' value={config.prediction} onChange={event => updateConfig({ prediction: Math.max(0, Math.min(9, Number(event.target.value))) })} disabled={config.autoLock || config.contractType === 'EVEN' || config.contractType === 'ODD'} /></label>
                        <label className='bulk-field'>BASE STAKE<input type='number' min='0.35' step='0.01' value={config.baseStake} onChange={event => updateConfig({ baseStake: event.target.value })} /></label>
                        <label className='bulk-field'>MARTINGALE MULTIPLIER<input type='number' min='1' step='0.1' max='3' value={config.multiplier} onChange={event => updateConfig({ multiplier: event.target.value })} /></label>
                        <label className='bulk-field'>LOSS / STEP CAP<input type='number' min='0' max='5' value={config.lossCap} onChange={event => updateConfig({ lossCap: event.target.value })} /></label>
                        <label className='bulk-field'>NO. OF TRADES<input type='number' min='1' max='100' value={config.tradeCount} onChange={event => updateConfig({ tradeCount: event.target.value })} /></label>
                        <label className='bulk-field'>TAKE PROFIT<input type='number' min='0' step='0.01' value={config.takeProfit} onChange={event => updateConfig({ takeProfit: event.target.value })} /></label>
                        <label className='bulk-field'>STOP LOSS<input type='number' min='0' step='0.01' value={config.stopLoss} onChange={event => updateConfig({ stopLoss: event.target.value })} /></label>
                    </div>
                    <p className='bulk-config-note'>Settings are stored in this browser. Run Bulk places confirmed 1-tick digit contracts on the active Deriv account; the loss-step cap is limited to 5 and TP/SL limits are checked between settled contracts.</p>
                </section>

                <section className='bulk-panel bulk-feed'>
                    <div className='bulk-panel-head'><div><span className='bulk-kicker'>LIVE EXECUTION & TICK FEED</span><h2>ACCOUNT TELEMETRY</h2></div><span className={isConnected ? 'bulk-live-pill' : 'bulk-idle-pill'}><i />{isConnected ? 'SOCKET OPEN' : 'DISCONNECTED'}</span></div>
                    <div className='bulk-account-slot'><span className='bulk-slot-led' /><div><b>DERIV ACCOUNT · SLOT 01</b><small>{activeLoginid || 'Connect using the Log in control above'}</small></div><strong>{isAuthorized ? 'AUTHORIZED' : 'NOT AUTHORIZED'}</strong></div>
                    <div className='bulk-exec-metrics'><div><small>DISPATCHES</small><b>{dispatchCount}</b></div><div><small>MARTINGALE STEP</small><b>{martingaleStep} / {config.lossCap}</b></div><div><small>WIN / LOSS STREAK</small><b>{winLossStreak}</b></div><div><small>NEXT STAKE</small><b>{currentStake.toFixed(2)}</b></div><div><small>ORDER RTT</small><b>{orderLatency === null ? '—' : orderLatency + ' ms'}</b></div></div>
                    <div className='bulk-tick-head'><b>LIVE TICKS · {selectedMarket.symbol}</b><span>{latestTick ? latestTick.quote : 'WAITING FOR TICKS'}</span></div>
                    <div className='bulk-tick-strip'>{tickDigits.length ? tickDigits.map((tick, index) => <span key={tick.epoch + '-' + index} className={tick.digit % 2 === 0 ? 'even' : 'odd'}><b>{tick.digit}</b><small>{new Date(tick.epoch * 1000).toLocaleTimeString([], { hour12: false })}</small></span>) : <p>Live tick stream appears when Deriv is connected.</p>}</div>
                    <div className='bulk-dispatch-log'><div><b>CONTRACT DISPATCH LOG</b><span>{executionStatus}</span></div><div className='bulk-execution-actions'><button type='button' disabled={isExecuting} onClick={() => void startBulkExecution()}>▶ RUN BULK</button><button type='button' disabled={!isExecuting} onClick={stopBulkExecution}>■ STOP</button><b className={netProfit >= 0 ? 'profit-positive' : 'profit-negative'}>NET {netProfit.toFixed(2)} {client?.currency || ''}</b></div><div className='bulk-dispatch-events'>{dispatchLog.length ? dispatchLog.map((entry, index) => <p key={entry + index}>{entry}</p>) : <p>No contracts dispatched in this session.</p>}</div><small>1-tick digit contracts · orders sent to the active demo/real account only after the confirmation prompt · stop waits for any open contract to settle.</small></div>
                </section>
            </div>

            <section className='bulk-panel bulk-radar-table'>
                <div className='bulk-panel-head'><div><span className='bulk-kicker'>MARKET RANKING</span><h2>VOLATILITY SCAN RESULTS</h2></div><span className='bulk-telemetry-tag'>{scanResults.length} LIVE RESULTS · CYCLE {scanCycle}</span></div>
                <div className='bulk-table-wrap'><table><thead><tr><th>RANK</th><th>INSTRUMENT</th><th>PREDICTION</th><th>EMPIRICAL FREQUENCY</th><th>SAMPLE</th><th>STATUS</th></tr></thead><tbody>{scanResults.map((result, index) => <tr key={result.market.symbol} className={index === 0 ? 'top-pick' : ''}><td>#{index + 1}</td><td>{result.market.name}<small>{result.market.symbol}</small></td><td>{String(result.prediction)}</td><td><span className='bulk-score'><i style={{ width: result.confidence + '%' }} />{result.confidence.toFixed(1)}%</span></td><td>{result.samples}</td><td>{index === 0 && config.autoLock ? 'AUTO-LOCK CANDIDATE' : 'OBSERVED'}</td></tr>)}{!scanResults.length && <tr><td colSpan={6} className='bulk-empty'>Connect Deriv and start the scanner to populate live market rankings.</td></tr>}</tbody></table></div>
            </section>

            <section className='bulk-panel bulk-log-panel'><div className='bulk-panel-head'><div><span className='bulk-kicker'>SYSTEM EVENT STREAM</span><h2>LIVE SCAN LOG</h2></div><span className='bulk-telemetry-tag'>LATEST 8 EVENTS</span></div><div className='bulk-log-list'>{scanLog.map((entry, index) => <p key={entry + index}><i />{entry}</p>)}</div></section>
        </main>
    );
});

export default BulkTrader;
