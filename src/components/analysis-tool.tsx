import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api_base } from '@/external/bot-skeleton';
import { useApiBase } from '@/hooks/useApiBase';
import { CONNECTION_STATUS } from '@/external/bot-skeleton/services/api/observables/connection-status-stream';
import './analysis-tool.scss';

type Tick = { quote: number; epoch: number; digit: number };
type AnalysisMode = 'OVER' | 'UNDER';
type Market = { label: string; symbol: string };
type Signal = { name: string; entry: number; percent: number };
type ScanResult = {
    market: Market;
    count: number;
    topDigits: number[];
    signals: Signal[];
    rankPercent: number;
    over2: number;
    over3: number;
    under7: number;
    under6: number;
    error?: string;
};
type AnalysisConfig = { symbol: string; mode: AnalysisMode; barrier: number; windowSize: number };

const CONFIG_KEY = 'luxen-pro-empire-analysis-config-v1';
const DEFAULT_CONFIG: AnalysisConfig = { symbol: '1HZ100V', mode: 'OVER', barrier: 2, windowSize: 1000 };
const MARKETS: Market[] = [
    { label: 'Volatility 10 (1s)', symbol: '1HZ10V' },
    { label: 'Volatility 15 (1s)', symbol: '1HZ15V' },
    { label: 'Volatility 25 (1s)', symbol: '1HZ25V' },
    { label: 'Volatility 30 (1s)', symbol: '1HZ30V' },
    { label: 'Volatility 50 (1s)', symbol: '1HZ50V' },
    { label: 'Volatility 75 (1s)', symbol: '1HZ75V' },
    { label: 'Volatility 90 (1s)', symbol: '1HZ90V' },
    { label: 'Volatility 100 (1s)', symbol: '1HZ100V' },
    { label: 'Volatility 150 (1s)', symbol: '1HZ150V' },
    { label: 'Volatility 10', symbol: 'R_10' },
    { label: 'Volatility 25', symbol: 'R_25' },
    { label: 'Volatility 50', symbol: 'R_50' },
    { label: 'Volatility 75', symbol: 'R_75' },
    { label: 'Volatility 100', symbol: 'R_100' },
    { label: 'Jump 10', symbol: 'JD10' },
    { label: 'Jump 25', symbol: 'JD25' },
    { label: 'Jump 50', symbol: 'JD50' },
    { label: 'Jump 75', symbol: 'JD75' },
    { label: 'Jump 100', symbol: 'JD100' },
];

const readConfig = (): AnalysisConfig => {
    if (typeof window === 'undefined') return DEFAULT_CONFIG;
    try {
        const saved = JSON.parse(window.localStorage.getItem(CONFIG_KEY) || '{}');
        return {
            symbol: MARKETS.some(market => market.symbol === saved.symbol) ? saved.symbol : DEFAULT_CONFIG.symbol,
            mode: saved.mode === 'UNDER' ? 'UNDER' : 'OVER',
            barrier: [2, 7].includes(Number(saved.barrier)) ? Number(saved.barrier) : DEFAULT_CONFIG.barrier,
            windowSize: [100, 250, 500, 1000].includes(Number(saved.windowSize)) ? Number(saved.windowSize) : DEFAULT_CONFIG.windowSize,
        };
    } catch {
        return DEFAULT_CONFIG;
    }
};

const digitFromQuote = (quote: number, pipSize = 2) => {
    const fixed = Number(quote).toFixed(Math.max(0, Math.min(8, pipSize)));
    const digits = fixed.replace('.', '').replace('-', '');
    return Number(digits.slice(-1));
};

const toTicks = (history: any, pipSize = 2): Tick[] => {
    if (!history?.prices || !history?.times) return [];
    return history.prices.map((price: number, index: number) => ({
        quote: Number(price),
        epoch: Number(history.times[index]),
        digit: digitFromQuote(Number(price), pipSize),
    })).filter((tick: Tick) => Number.isFinite(tick.quote) && Number.isFinite(tick.epoch)).slice(-1000);
};

const apiErrorMessage = (reason: any, fallback: string) => {
    if (reason instanceof Error && reason.message) return reason.message;
    const message = reason?.error?.message ?? reason?.message ?? reason?.error ?? reason;
    return typeof message === 'string' && message.trim() ? message : fallback;
};

const clock = (epoch: number) => new Date(epoch * 1000).toLocaleTimeString([], { hour12: false });

const getStats = (ticks: Tick[]) => {
    const counts = Array.from({ length: 10 }, (_, digit) => ticks.filter(tick => tick.digit === digit).length);
    const percentages = counts.map(count => ticks.length ? count / ticks.length * 100 : 0);
    const ranking = counts.map((count, digit) => ({ digit, count, percent: percentages[digit] }))
        .sort((a, b) => b.count - a.count || a.digit - b.digit);
    const pct = (digits: number[]) => ticks.length ? counts.reduce((sum, count, digit) => sum + (digits.includes(digit) ? count : 0), 0) / ticks.length * 100 : 0;
    return { counts, percentages, ranking, pct };
};

const getSignals = (ticks: Tick[]): { topDigits: number[]; signals: Signal[]; rankPercent: number; over2: number; over3: number; under7: number; under6: number } => {
    const stats = getStats(ticks);
    const topDigits = stats.ranking.slice(0, 2).map(item => item.digit);
    const over2 = stats.pct([3, 4, 5, 6, 7, 8, 9]);
    const over3 = stats.pct([4, 5, 6, 7, 8, 9]);
    const under7 = stats.pct([0, 1, 2, 3, 4, 5, 6]);
    const under6 = stats.pct([0, 1, 2, 3, 4, 5]);
    const low = (digits: number[]) => digits.every(digit => stats.percentages[digit] < 9.9);
    const topOn = (digits: number[]) => topDigits.length === 2 && topDigits.every(digit => digits.includes(digit));
    const leastOf = (digits: number[]) => [...digits].sort((a, b) => stats.counts[a] - stats.counts[b] || a - b)[0];
    const signals: Signal[] = [];
    if (ticks.length >= 1000 && low([0, 1, 2]) && over2 > 71.5 && topOn([4, 5, 6, 7, 8, 9])) {
        signals.push({ name: 'OVER 2', entry: leastOf([1, 2]), percent: over2 });
    }
    if (ticks.length >= 1000 && low([0, 1, 2, 3]) && over3 > 61.5 && topOn([4, 5, 6, 7, 8, 9])) {
        signals.push({ name: 'OVER 3', entry: leastOf([1, 2, 3]), percent: over3 });
    }
    if (ticks.length >= 1000 && low([7, 8, 9]) && under7 > 71.5 && topOn([0, 1, 2, 3, 4, 5])) {
        signals.push({ name: 'UNDER 7', entry: leastOf([7, 8]), percent: under7 });
    }
    if (ticks.length >= 1000 && low([6, 7, 8, 9]) && under6 > 61.5 && topOn([0, 1, 2, 3, 4, 5])) {
        signals.push({ name: 'UNDER 6', entry: leastOf([6, 7, 8]), percent: under6 });
    }
    return { topDigits, signals, rankPercent: Math.max(over2, over3, under7, under6), over2, over3, under7, under6 };
};

const AnalysisTool = () => {
    const { connectionStatus } = useApiBase();
    const [config, setConfig] = useState<AnalysisConfig>(readConfig);
    const [ticks, setTicks] = useState<Tick[]>([]);
    const [status, setStatus] = useState('WAITING FOR DERIV CONNECTION');
    const [error, setError] = useState('');
    const [isPaused, setIsPaused] = useState(false);
    const [feedRestartCount, setFeedRestartCount] = useState(0);
    const [availableSymbols, setAvailableSymbols] = useState<string[]>([]);
    const [scanResults, setScanResults] = useState<ScanResult[]>([]);
    const [scanStatus, setScanStatus] = useState<'IDLE' | 'SCANNING' | 'COMPLETE' | 'ERROR'>('IDLE');
    const [scanProgress, setScanProgress] = useState(0);
    const [scanError, setScanError] = useState('');
    const pausedRef = useRef(false);
    const scanRunRef = useRef(0);

    const { symbol, mode, barrier, windowSize } = config;
    const selectedMarket = MARKETS.find(market => market.symbol === symbol) || MARKETS[0];
    const updateConfig = (patch: Partial<AnalysisConfig>) => setConfig(previous => ({ ...previous, ...patch }));

    useEffect(() => {
        try { window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config)); } catch { /* storage may be disabled */ }
    }, [config]);

    useEffect(() => {
        const api = api_base.api;
        if (connectionStatus !== CONNECTION_STATUS.OPENED || !api) {
            setStatus('WAITING FOR DERIV CONNECTION');
            setAvailableSymbols([]);
            return;
        }
        let mounted = true;
        api.send({ active_symbols: 'brief' }).then((response: any) => {
            if (!mounted) return;
            if (response?.error) throw new Error(response.error.message || 'Unable to load active markets');
            const symbols = (response?.active_symbols || []).map((item: any) => String(item.symbol));
            setAvailableSymbols(symbols);
        }).catch((reason: any) => {
            if (mounted) setError(apiErrorMessage(reason, 'Unable to read Deriv active markets'));
        });
        return () => { mounted = false; };
    }, [connectionStatus]);

    useEffect(() => {
        let subscriptionId: string | undefined;
        let mounted = true;
        const api = api_base.api;
        pausedRef.current = false;
        setIsPaused(false);
        setTicks([]);
        setError('');
        if (connectionStatus !== CONNECTION_STATUS.OPENED || !api || api.connection.readyState !== 1) {
            setStatus('WAITING FOR DERIV CONNECTION');
            return;
        }
        setStatus('CONNECTING');
        const messageSubscription = api.onMessage().subscribe(({ data }: any) => {
            if (!mounted || pausedRef.current || data?.msg_type !== 'tick' || data?.tick?.symbol !== symbol) return;
            const tick = data.tick;
            const quote = Number(tick.quote);
            const pipSize = Number(tick.pip_size ?? 2);
            setTicks(previous => [...previous, {
                quote,
                epoch: Number(tick.epoch),
                digit: digitFromQuote(quote, pipSize),
            }].slice(-1000));
        });
        api.send({ ticks_history: symbol, count: 1000, end: 'latest', style: 'ticks', subscribe: 1 }).then((response: any) => {
            if (!mounted) {
                if (response?.subscription?.id) api.send({ forget: response.subscription.id }).catch(() => undefined);
                return;
            }
            if (response?.error) throw new Error(response.error.message || 'Unable to retrieve tick history');
            const historyTicks = toTicks(response?.history, Number(response?.pip_size ?? 2));
            setTicks(historyTicks);
            subscriptionId = response?.subscription?.id;
            // The shared message listener already consumes tick events by symbol.
            // Some Deriv API response wrappers omit subscription metadata; don't
            // incorrectly mark the feed failed when history and tick stream opened.
            setStatus('CONNECTED');
        }).catch((reason: any) => {
            if (mounted) {
                setStatus('FEED ERROR');
                setError(apiErrorMessage(reason, 'Unable to connect to live Deriv ticks'));
            }
        });
        return () => {
            mounted = false;
            messageSubscription?.unsubscribe?.();
            if (subscriptionId) api.send({ forget: subscriptionId }).catch(() => undefined);
        };
    }, [symbol, connectionStatus, feedRestartCount]);

    const visibleTicks = useMemo(() => ticks.slice(-windowSize), [ticks, windowSize]);
    const stats = useMemo(() => getStats(visibleTicks), [visibleTicks]);
    const latest = ticks[ticks.length - 1];
    const recent = visibleTicks.slice(-30).reverse();
    const ldp = stats.ranking.length ? stats.ranking[stats.ranking.length - 1] : undefined;
    const over = stats.pct(Array.from({ length: 9 - barrier }, (_, index) => barrier + 1 + index));
    const under = stats.pct(Array.from({ length: barrier }, (_, index) => index));
    const modePercent = mode === 'OVER' ? over : under;
    const rankClass = (digit: number) => {
        const rank = stats.ranking.findIndex(item => item.digit === digit);
        return rank === 0 ? 'most' : rank === 1 ? 'second' : rank === 8 ? 'second-least' : rank === 9 ? 'least' : '';
    };

    const startFeed = () => {
        pausedRef.current = false;
        setIsPaused(false);
        setStatus('CONNECTED');
    };
    const stopFeed = () => {
        pausedRef.current = true;
        setIsPaused(true);
        setStatus('PAUSED');
    };

    const scanMarkets = useCallback(async () => {
        const api = api_base.api;
        if (connectionStatus !== CONNECTION_STATUS.OPENED || !api || api.connection.readyState !== 1) {
            setScanStatus('ERROR');
            setScanError('Deriv live connection is not open. Reconnect the feed before scanning.');
            return;
        }
        const runId = ++scanRunRef.current;
        const scanList = MARKETS.filter(market => availableSymbols.includes(market.symbol));
        if (!scanList.length) {
            setScanStatus('ERROR');
            setScanError('No configured synthetic markets were returned by Deriv active_symbols.');
            return;
        }
        setScanStatus('SCANNING');
        setScanProgress(0);
        setScanError('');
        setScanResults([]);
        const results: ScanResult[] = [];
        try {
            for (let index = 0; index < scanList.length; index += 4) {
                if (scanRunRef.current !== runId) return;
                const batch = scanList.slice(index, index + 4);
                const batchResults = await Promise.all(batch.map(async market => {
                    try {
                        const response: any = await api.send({ ticks_history: market.symbol, count: 1000, end: 'latest', style: 'ticks' });
                        if (response?.error) throw new Error(response.error.message || 'History request failed');
                        const historyTicks = toTicks(response?.history, Number(response?.pip_size ?? 2));
                        if (historyTicks.length < 1000) throw new Error('Only ' + historyTicks.length + ' of 1,000 ticks returned');
                        const analysis = getSignals(historyTicks);
                        return { market, count: historyTicks.length, ...analysis };
                    } catch (reason) {
                        return {
                            market, count: 0, topDigits: [], signals: [], rankPercent: 0,
                            over2: 0, over3: 0, under7: 0, under6: 0,
                            error: reason instanceof Error ? reason.message : 'Market scan failed',
                        };
                    }
                }));
                results.push(...batchResults);
                setScanProgress(Math.min(100, Math.round(results.length / scanList.length * 100)));
            }
            if (scanRunRef.current !== runId) return;
            setScanResults(results.sort((a, b) => b.rankPercent - a.rankPercent));
            setScanStatus('COMPLETE');
        } catch (reason) {
            if (scanRunRef.current === runId) {
                setScanStatus('ERROR');
                setScanError(reason instanceof Error ? reason.message : 'Market scan failed');
            }
        }
    }, [availableSymbols, connectionStatus]);

    const readyCount = MARKETS.filter(market => availableSymbols.includes(market.symbol)).length;
    const scanSummary = scanResults.reduce((sum, result) => sum + result.signals.length, 0);

    return (
        <main className='luxen-analysis'>
            <section className='lat-panel lat-intelligence'>
                <div className='lat-panel-heading lat-intel-heading'>
                    <div><h2>DIGIT INTELLIGENCE PANEL</h2><small>LIVE DERIV TICK FEED · ANALYSIS ONLY</small></div>
                    <b className={status === 'CONNECTED' || status === 'PAUSED' ? 'lat-connected' : 'lat-disconnected'}><i /> {status}</b>
                </div>
                <div className='lat-intel-controls'>
                    <label>CHOOSE MARKET<select value={symbol} onChange={event => { updateConfig({ symbol: event.target.value }); }}>{MARKETS.map(market => <option key={market.symbol} value={market.symbol}>{market.label}</option>)}</select></label>
                    <label>NO. OF TICKS<select value={windowSize} onChange={event => updateConfig({ windowSize: Number(event.target.value) })}>{[100, 250, 500, 1000].map(size => <option key={size} value={size}>{size.toLocaleString()} TICKS</option>)}</select></label>
                    <div className='lat-contract-toggle'><span>MARKET TYPE</span><div><button className={mode === 'OVER' ? 'active' : ''} onClick={() => updateConfig({ mode: 'OVER' })} type='button'>OVER</button><button className={mode === 'UNDER' ? 'active' : ''} onClick={() => updateConfig({ mode: 'UNDER' })} type='button'>UNDER</button></div></div>
                    <label>BARRIER<select value={barrier} onChange={event => updateConfig({ barrier: Number(event.target.value) })}><option value={2}>OVER / UNDER 2</option><option value={7}>OVER / UNDER 7</option></select></label>
                    <div className='lat-feed-actions'>{isPaused ? <button onClick={startFeed} type='button'>▶ RESUME</button> : <button onClick={stopFeed} type='button'>Ⅱ PAUSE</button>}<button className='lat-icon-button' title='Reconnect live feed' onClick={() => { setTicks([]); setError(''); setStatus('CONNECTING'); setFeedRestartCount(count => count + 1); }} type='button'>↻ RECONNECT</button></div>
                </div>
                {error && <p className='lat-error'>{error}</p>}
                <div className='lat-intel-metrics'>
                    <div><small>MARKET PRICE</small><strong>{latest ? latest.quote.toFixed(2) : '—'}</strong><em>{latest ? clock(latest.epoch) : 'WAITING FOR PRICE'}</em></div>
                    <div><small>LDP · LOWEST-FREQUENCY DIGIT</small><strong className='lat-ldp'>{ldp ? ldp.digit : '—'}</strong><em>{ldp ? ldp.percent.toFixed(2) + '% in selected window' : 'AWAITING SAMPLE'}</em></div>
                    <div><small>{mode} {barrier} OBSERVED FREQUENCY</small><strong>{visibleTicks.length ? modePercent.toFixed(2) + '%' : '—'}</strong><em>{visibleTicks.length.toLocaleString()} / {windowSize.toLocaleString()} ticks</em></div>
                    <div><small>LIVE FEED</small><strong className={status === 'CONNECTED' ? 'lat-connected' : 'lat-disconnected'}>{status === 'CONNECTED' ? 'CONNECTED' : status}</strong><em>{latest ? 'Last tick ' + clock(latest.epoch) : 'No live ticks yet'}</em></div>
                </div>
            </section>

            <div className='lat-four-grid'>
                <section className='lat-panel lat-distribution'>
                    <div className='lat-panel-heading'><h2>DIGIT DISTRIBUTION · D-CIRCLES</h2><span>LAST {windowSize.toLocaleString()} TICKS · {visibleTicks.length} LOADED</span></div>
                    <div className='lat-digit-grid'>
                        {stats.ranking.slice().sort((a, b) => a.digit - b.digit).map(item => {
                            const color = rankClass(item.digit);
                            return <div className='lat-digit-item' key={item.digit}>
                                <div className={'lat-digit-ball ' + color + (latest?.digit === item.digit ? ' current' : '')}>{item.digit}</div>
                                <strong>{item.percent.toFixed(2)}%</strong><small>{item.count.toLocaleString()}× {color === 'most' ? 'MOST' : color === 'second' ? '2ND MOST' : color === 'second-least' ? '2ND LEAST' : color === 'least' ? 'LEAST' : 'DIGIT'}</small>
                                <div className={'lat-digit-track ' + color}><i style={{ width: item.percent + '%' }} /></div>
                            </div>;
                        })}
                    </div>
                    <div className='lat-legend'><span className='most'>● MOST</span><span className='second'>● 2ND MOST</span><span className='second-least'>● 2ND LEAST</span><span className='least'>● LEAST</span><span className='current-key'>◎ CURRENT DIGIT</span></div>
                </section>

                <section className='lat-panel lat-recent'>
                    <div className='lat-panel-heading'><h2>LAST 30 DIGITS</h2><span>FROM {windowSize.toLocaleString()}-TICK WINDOW · NEWEST FIRST</span></div>
                    <div className='lat-recent-grid'>
                        {recent.map((tick, index) => <div className='lat-recent-item' key={tick.epoch + '-' + index}>
                            <span className={'lat-mini-ball ' + rankClass(tick.digit) + (index === 0 ? ' current' : '')}>{tick.digit}</span>
                            <small>{clock(tick.epoch)}</small>
                        </div>)}
                        {!recent.length && <p className='lat-empty'>Waiting for live tick history…</p>}
                    </div>
                </section>

                <section className='lat-panel lat-scanner'>
                    <div className='lat-panel-heading lat-scanner-heading'>
                        <div><h2>MARKET SCANNER</h2><small>{status === 'CONNECTED' ? 'DERIV FEED CONNECTED' : 'WAITING FOR DERIV FEED'} · {readyCount}/{MARKETS.length} MARKETS READY</small></div>
                        <button className='lat-scan-button' type='button' onClick={scanMarkets} disabled={scanStatus === 'SCANNING' || readyCount === 0}>{scanStatus === 'SCANNING' ? 'SCANNING…' : 'SCAN MARKETS'}</button>
                    </div>
                    <div className='lat-scanner-meta'><span>ANALYSED AT 1,000 TICKS</span><b>{scanStatus === 'SCANNING' ? scanProgress + '% COMPLETE' : scanStatus === 'COMPLETE' ? scanSummary + ' SIGNALS FOUND' : scanStatus}</b></div>
                    {scanStatus === 'SCANNING' && <div className='lat-scan-progress'><i style={{ width: scanProgress + '%' }} /></div>}
                    {scanError && <p className='lat-error'>{scanError}</p>}
                    <div className='lat-scanner-table-wrap'>
                        <table className='lat-scanner-table'>
                            <thead><tr><th>MARKET · HIGHEST % FIRST</th><th>TOP 2</th><th>OVER 2 / 3</th><th>UNDER 7 / 6</th><th>SIGNAL / ENTRY</th></tr></thead>
                            <tbody>
                                {scanResults.map(result => <tr key={result.market.symbol} className={result.signals.length ? 'has-signal' : ''}>
                                    <td><strong>{result.market.label}</strong><small>{result.count ? '1,000 TICKS' : result.error || 'NO DATA'}</small></td>
                                    <td>{result.topDigits.length ? result.topDigits.map((digit, index) => <b className={index === 0 ? 'scan-green' : 'scan-blue'} key={digit}>{digit}</b>) : '—'}</td>
                                    <td><span>{result.over2.toFixed(1)}%</span><small>{result.over3.toFixed(1)}%</small></td>
                                    <td><span>{result.under7.toFixed(1)}%</span><small>{result.under6.toFixed(1)}%</small></td>
                                    <td>{result.signals.length ? result.signals.map(signal => <b className='lat-signal-pill' key={signal.name}>{signal.name} · ENTRY {signal.entry} · {signal.percent.toFixed(1)}%</b>) : <span className='lat-no-signal'>{result.error ? 'UNAVAILABLE' : 'NO SIGNAL'}</span>}</td>
                                </tr>)}
                                {!scanResults.length && <tr><td colSpan={5} className='lat-empty-row'>{scanStatus === 'IDLE' ? 'Select SCAN MARKETS to analyse the latest 1,000 ticks across available markets.' : 'Scanner results will appear here.'}</td></tr>}
                            </tbody>
                        </table>
                    </div>
                    <small className='lat-disclaimer'>Scanner rules are applied exactly to the selected 1,000-tick sample. A signal is a statistical filter, not a forecast or guarantee. The scanner never places trades.</small>
                </section>
            </div>
        </main>
    );
};

export default AnalysisTool;
