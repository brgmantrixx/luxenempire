import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api_base } from '@/external/bot-skeleton';
import { useApiBase } from '@/hooks/useApiBase';
import { CONNECTION_STATUS } from '@/external/bot-skeleton/services/api/observables/connection-status-stream';
import './analysis-tool.scss';

type Tick = { quote: number; epoch: number; digit: number };
type AnalysisMode = 'OVER' | 'UNDER' | 'DIGIT';

const MARKETS = [
    { label: 'Volatility 100 (1s)', symbol: '1HZ100V' },
    { label: 'Volatility 75 (1s)', symbol: '1HZ75V' },
    { label: 'Volatility 50 (1s)', symbol: '1HZ50V' },
    { label: 'Volatility 25 (1s)', symbol: '1HZ25V' },
    { label: 'Volatility 10 (1s)', symbol: '1HZ10V' },
    { label: 'Volatility 100', symbol: 'R_100' },
    { label: 'Volatility 75', symbol: 'R_75' },
    { label: 'Volatility 50', symbol: 'R_50' },
    { label: 'Volatility 25', symbol: 'R_25' },
    { label: 'Volatility 10', symbol: 'R_10' },
];

const digitFromQuote = (quote: number, pipSize = 2) => {
    const fixed = Number(quote).toFixed(Math.max(0, Math.min(8, pipSize)));
    const digits = fixed.replace('.', '').replace('-', '');
    return Number(digits.slice(-1));
};

const clock = (epoch: number) => new Date(epoch * 1000).toLocaleTimeString([], { hour12: false });

const AnalysisTool = () => {
    const { connectionStatus } = useApiBase();
    const [symbol, setSymbol] = useState('1HZ100V');
    const [mode, setMode] = useState<AnalysisMode>('OVER');
    const [barrier, setBarrier] = useState(2);
    const [ticks, setTicks] = useState<Tick[]>([]);
    const [status, setStatus] = useState('CONNECTING');
    const [error, setError] = useState('');
    const [isPaused, setIsPaused] = useState(false);
    const [windowSize, setWindowSize] = useState(1000);
    const [feedNonce, setFeedNonce] = useState(0);
    const pausedRef = useRef(false);

    const connect = useCallback(async () => {
        const api = api_base.api;
        if (connectionStatus !== CONNECTION_STATUS.OPENED || !api || api.connection.readyState !== 1) {
            setStatus('WAITING FOR DERIV CONNECTION');
            return;
        }
        setError('');
        setStatus('CONNECTING');
        try {
            const response: any = await api.send({
                ticks_history: symbol,
                count: 1000,
                end: 'latest',
                style: 'ticks',
                subscribe: 1,
            });
            if (response?.error) throw new Error(response.error.message || 'Unable to retrieve tick history');
            const history = response?.history;
            if (history?.prices && history?.times) {
                const pipSize = Number(response?.pip_size ?? 2);
                const initial: Tick[] = history.prices.map((price: number, index: number) => ({
                    quote: Number(price),
                    epoch: Number(history.times[index]),
                    digit: digitFromQuote(Number(price), pipSize),
                }));
                setTicks(initial.slice(-1000));
            }
            const subscriptionId = response?.subscription?.id;
            if (!subscriptionId) throw new Error('Deriv did not return a tick subscription ID');
            setStatus('CONNECTED');
            pausedRef.current = false;
            setIsPaused(false);
            return subscriptionId as string;
        } catch (e) {
            setStatus('FEED ERROR');
            setError(e instanceof Error ? e.message : 'Unable to connect to the live tick feed');
            return undefined;
        }
    }, [symbol, connectionStatus]);

    useEffect(() => {
        let subscriptionId: string | undefined;
        let mounted = true;
        const api = api_base.api;
        if (connectionStatus !== CONNECTION_STATUS.OPENED || !api || api.connection.readyState !== 1) {
            setStatus('WAITING FOR DERIV CONNECTION');
            return;
        }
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
        connect().then(id => {
            if (!mounted && id && api_base.api) api_base.api.send({ forget: id }).catch(() => undefined);
            else subscriptionId = id;
        });
        return () => {
            mounted = false;
            messageSubscription?.unsubscribe?.();
            if (subscriptionId && api_base.api) api_base.api.send({ forget: subscriptionId }).catch(() => undefined);
        };
    }, [symbol, connect, feedNonce, connectionStatus]);

    const visibleTicks = useMemo(() => ticks.slice(-windowSize), [ticks, windowSize]);
    const frequencies = useMemo(() => Array.from({ length: 10 }, (_, digit) => {
        const count = visibleTicks.filter(tick => tick.digit === digit).length;
        return { digit, count, percent: visibleTicks.length ? (count / visibleTicks.length) * 100 : 0 };
    }), [visibleTicks]);
    const ranked = useMemo(() => [...frequencies].sort((a, b) => b.count - a.count), [frequencies]);
    const latest = ticks[ticks.length - 1];
    const even = visibleTicks.filter(tick => tick.digit % 2 === 0).length;
    const odd = visibleTicks.length - even;
    const over = visibleTicks.filter(tick => tick.digit > barrier).length;
    const under = visibleTicks.filter(tick => tick.digit < barrier).length;
    const recent = ticks.slice(-30).reverse();
    const modeStats = mode === 'OVER' ? over : mode === 'UNDER' ? under : visibleTicks.filter(tick => tick.digit === barrier).length;
    const modePercent = visibleTicks.length ? (modeStats / visibleTicks.length) * 100 : 0;
    const most = ranked[0];
    const least = ranked[ranked.length - 1];
    const rankClass = (digit: number) => {
        const rank = ranked.findIndex(item => item.digit === digit);
        return rank === 0 ? 'most' : rank === 1 ? 'second' : rank === 8 ? 'second-least' : rank === 9 ? 'least' : '';
    };

    const stopFeed = async () => {
        pausedRef.current = true;
        setIsPaused(true);
        setStatus('PAUSED');
    };
    const startFeed = async () => {
        pausedRef.current = false;
        setIsPaused(false);
        setStatus('CONNECTED');
    };

    return (
        <main className='luxen-analysis'>
            <section className='lat-top'>
                <div className='lat-title'>
                    <div><span>DERIV DIGIT INTELLIGENCE PANEL</span><small>LIVE MARKET OBSERVATION · STATISTICAL ANALYSIS ONLY</small></div>
                    <b className={status === 'CONNECTED' ? 'lat-connected' : 'lat-disconnected'}>{status}</b>
                </div>
                <div className='lat-controls'>
                    <label>MARKET<select value={symbol} onChange={event => { setTicks([]); setSymbol(event.target.value); }}>{
                        MARKETS.map(market => <option key={market.symbol} value={market.symbol}>{market.label}</option>)
                    }</select></label>
                    <label>ANALYSIS TYPE<select value={mode} onChange={event => setMode(event.target.value as AnalysisMode)}>
                        <option value='OVER'>OVER</option><option value='UNDER'>UNDER</option><option value='DIGIT'>DIGIT</option>
                    </select></label>
                    <label>BARRIER<select value={barrier} onChange={event => setBarrier(Number(event.target.value))}>
                        {Array.from({ length: 10 }, (_, digit) => <option key={digit} value={digit}>{digit}</option>)}
                    </select></label>
                    <label>TICK WINDOW<select value={windowSize} onChange={event => setWindowSize(Number(event.target.value))}>
                        {[100, 250, 500, 1000].map(size => <option key={size} value={size}>{size}</option>)}
                    </select></label>
                    <div className='lat-feed-actions'>
                        {isPaused ? <button onClick={startFeed}>▶ RESUME</button> : <button onClick={stopFeed}>Ⅱ PAUSE</button>}
                        <button className='lat-icon-button' title='Reconnect feed' onClick={() => { setTicks([]); setFeedNonce(value => value + 1); }}>↻</button>
                    </div>
                </div>
                {error && <p className='lat-error'>{error}</p>}
                <div className='lat-metrics'>
                    <div><small>LAST QUOTE</small><strong>{latest ? latest.quote : '—'}</strong></div>
                    <div><small>LAST DIGIT</small><strong>{latest ? latest.digit : '—'}</strong></div>
                    <div><small>TICKS LOADED</small><strong>{visibleTicks.length.toLocaleString()}</strong></div>
                    <div><small>{mode} {barrier}</small><strong>{modePercent.toFixed(2)}%</strong></div>
                </div>
            </section>

            <div className='lat-grid'>
                <section className='lat-panel lat-distribution'>
                    <div className='lat-panel-heading'><h2>DIGIT DISTRIBUTION · LAST {windowSize.toLocaleString()} TICKS</h2><span>{visibleTicks.length} / {windowSize}</span></div>
                    <div className='lat-digit-grid'>
                        {frequencies.map(item => {
                            const rank = ranked.findIndex(row => row.digit === item.digit);
                            const color = rank === 0 ? 'most' : rank === 1 ? 'second' : rank === 8 ? 'second-least' : rank === 9 ? 'least' : '';
                            return <div className='lat-digit-item' key={item.digit}>
                                <div className={'lat-digit-ball ' + color + (latest?.digit === item.digit ? ' current' : '')}>{item.digit}</div>
                                <strong>{item.percent.toFixed(2)}%</strong><small>{item.count}× {rank === 0 ? 'Most' : rank === 1 ? '2nd most' : rank === 9 ? 'Least' : rank === 8 ? '2nd least' : ''}</small>
                            </div>;
                        })}
                    </div>
                    <div className='lat-legend'><span className='most'>● Most</span><span className='second'>● 2nd most</span><span>● Others</span><span className='second-least'>● 2nd least</span><span className='least'>● Least</span><span>◎ Current digit</span></div>
                </section>

                <section className='lat-panel lat-frequency'>
                    <div className='lat-panel-heading'><h2>DIGIT FREQUENCY CHART</h2><span>LIVE %</span></div>
                    <div className='lat-bars'>
                        {frequencies.map(item => {
                            const rank = ranked.findIndex(row => row.digit === item.digit);
                            const color = rank === 0 ? 'most' : rank === 1 ? 'second' : rank === 8 ? 'second-least' : rank === 9 ? 'least' : '';
                            return <div className='lat-bar-col' key={item.digit}><b>{item.percent.toFixed(1)}</b><div className={'lat-bar ' + color} style={{ height: visibleTicks.length ? Math.max(2, item.percent / Math.max(1, ...frequencies.map(row => row.percent)) * 100) + '%' : '2px' }} /><small>{item.digit}</small><em>{item.count}</em></div>;
                        })}
                    </div>
                    <div className='lat-parity'>
                        <div><b>EVEN</b><strong>{visibleTicks.length ? (even / visibleTicks.length * 100).toFixed(2) : '0.00'}%</strong></div>
                        <div><b>ODD</b><strong>{visibleTicks.length ? (odd / visibleTicks.length * 100).toFixed(2) : '0.00'}%</strong></div>
                        <div><b>OVER {barrier}</b><strong>{visibleTicks.length ? (over / visibleTicks.length * 100).toFixed(2) : '0.00'}%</strong></div>
                        <div><b>UNDER {barrier}</b><strong>{visibleTicks.length ? (under / visibleTicks.length * 100).toFixed(2) : '0.00'}%</strong></div>
                    </div>
                </section>

                <section className='lat-panel lat-recent'>
                    <div className='lat-panel-heading'><h2>LAST 30 DIGITS</h2><span>NEWEST FIRST</span></div>
                    <div className='lat-recent-grid'>
                        {recent.map((tick, index) => <div className='lat-recent-item' key={tick.epoch + '-' + index}>
                            <span className={'lat-mini-ball ' + rankClass(tick.digit)}>{tick.digit}</span>
                            <small>{clock(tick.epoch)}</small>
                        </div>)}
                    </div>
                </section>

                <section className='lat-panel lat-alerts'>
                    <div className='lat-panel-heading'><h2>STRATEGY ALERTS</h2><span>OBSERVATION ONLY</span></div>
                    <p className='lat-neutral'>No alerts. Conditions are neutral.</p>
                    <p>Alerts describe statistical observations, not trade recommendations or guaranteed outcomes.</p>
                    <div className='lat-alert-table'>
                        <div><b>MARKET SCANNER</b><strong>{visibleTicks.length ? `Last ${visibleTicks.length} ticks · highest frequency: digit ${most.digit}` : 'Waiting for tick data'}</strong></div>
                        <div><b>TOP FREQUENCY</b><strong>{most ? `Digit ${most.digit} · ${most.percent.toFixed(2)}%` : '—'}</strong></div>
                        <div><b>LOWEST FREQUENCY</b><strong>{least ? `Digit ${least.digit} · ${least.percent.toFixed(2)}%` : '—'}</strong></div>
                        <div><b>PARITY BALANCE</b><strong>{visibleTicks.length ? `Even ${(even / visibleTicks.length * 100).toFixed(1)}% / Odd ${(odd / visibleTicks.length * 100).toFixed(1)}%` : '—'}</strong></div>
                    </div>
                    <small className='lat-disclaimer'>Observed frequency is descriptive historical data. It does not predict the next tick; each tick remains uncertain.</small>
                </section>
            </div>
        </main>
    );
};

export default AnalysisTool;
