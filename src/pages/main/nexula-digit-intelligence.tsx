import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './nexula-digit-intelligence.scss';

type Market = { name: string; aliases: string[]; fallback: string };
type Tick = { epoch: number; quote: number; digit: number; displayQuote: string };
type MarketState = { symbol: string; ticks: Tick[]; available: boolean; precision?: number };
type Alert = { market: string; symbol: string; direction: 'OVER 2' | 'UNDER 7'; confidence: number; entry: number; greenDigit: number };

const PUBLIC_WS = 'wss://api.derivws.com/trading/v1/options/ws/public';
const MARKETS: Market[] = [
    { name: 'Volatility 10 Index', aliases: ['volatility 10 index'], fallback: 'R_10' },
    { name: 'Volatility 25 Index', aliases: ['volatility 25 index'], fallback: 'R_25' },
    { name: 'Volatility 50 Index', aliases: ['volatility 50 index'], fallback: 'R_50' },
    { name: 'Volatility 75 Index', aliases: ['volatility 75 index'], fallback: 'R_75' },
    { name: 'Volatility 100 Index', aliases: ['volatility 100 index'], fallback: 'R_100' },
    { name: 'Volatility 10 (1s) Index', aliases: ['volatility 10 (1s)', 'volatility 10 1s'], fallback: '1HZ10V' },
    { name: 'Volatility 15 (1s) Index', aliases: ['volatility 15 (1s)', 'volatility 15 1s'], fallback: '1HZ15V' },
    { name: 'Volatility 25 (1s) Index', aliases: ['volatility 25 (1s)', 'volatility 25 1s'], fallback: '1HZ25V' },
    { name: 'Volatility 30 (1s) Index', aliases: ['volatility 30 (1s)', 'volatility 30 1s'], fallback: '1HZ30V' },
    { name: 'Volatility 50 (1s) Index', aliases: ['volatility 50 (1s)', 'volatility 50 1s'], fallback: '1HZ50V' },
    { name: 'Volatility 75 (1s) Index', aliases: ['volatility 75 (1s)', 'volatility 75 1s'], fallback: '1HZ75V' },
    { name: 'Volatility 90 (1s) Index', aliases: ['volatility 90 (1s)', 'volatility 90 1s'], fallback: '1HZ90V' },
    { name: 'Volatility 100 (1s) Index', aliases: ['volatility 100 (1s)', 'volatility 100 1s'], fallback: '1HZ100V' },
    { name: 'Jump 10 Index', aliases: ['jump 10 index'], fallback: 'JD10' },
    { name: 'Jump 25 Index', aliases: ['jump 25 index'], fallback: 'JD25' },
    { name: 'Jump 50 Index', aliases: ['jump 50 index'], fallback: 'JD50' },
    { name: 'Jump 75 Index', aliases: ['jump 75 index'], fallback: 'JD75' },
    { name: 'Step Index', aliases: ['step index'], fallback: 'stpRNG' },
    { name: 'Bear Market Index', aliases: ['bear market index'], fallback: 'BEAR' },
];

const precisionFromPip = (value: unknown): number | undefined => {
    const pip = Number(value);
    if (Number.isFinite(pip) && pip > 0 && pip < 1) return Math.max(0, Math.min(10, Math.round(-Math.log10(pip))));
    if (Number.isInteger(pip) && pip >= 0 && pip <= 10) return pip;
    return undefined;
};

const digitFromQuote = (quote: number, pipSize?: number) => {
    const precision = precisionFromPip(pipSize) ?? 2;
    const fixed = quote.toFixed(precision);
    return Number(fixed.charAt(fixed.length - 1));
};

const makeTick = (quote: number, epoch: number, pipSize?: number): Tick => {
    const precision = precisionFromPip(pipSize) ?? 2;
    return {
        epoch,
        quote,
        digit: digitFromQuote(quote, pipSize),
        displayQuote: Number.isFinite(quote) ? quote.toFixed(precision) : String(quote),
    };
};

const getStats = (ticks: Tick[]) => {
    const counts = Array.from({ length: 10 }, () => 0);
    ticks.forEach(tick => { if (tick.digit >= 0 && tick.digit <= 9) counts[tick.digit] += 1; });
    const total = ticks.length;
    const percentages = counts.map(count => total ? (count / total) * 100 : 0);
    const ranked = counts.map((count, digit) => ({ digit, count })).sort((a, b) => b.count - a.count || a.digit - b.digit);
    const over = Array.from({ length: 10 }, (_, threshold) =>
        total ? (counts.slice(threshold + 1).reduce((sum, count) => sum + count, 0) / total) * 100 : 0
    );
    const under = Array.from({ length: 10 }, (_, threshold) =>
        total ? (counts.slice(0, threshold).reduce((sum, count) => sum + count, 0) / total) * 100 : 0
    );
    return { counts, percentages, ranked, over, under, total };
};

const rankFor = (digit: number, ranked: { digit: number; count: number }[]) => {
    const index = ranked.findIndex(item => item.digit === digit);
    if (index === 0) return 'rank-first';
    if (index === 1) return 'rank-second';
    if (index === 8) return 'rank-ninth';
    if (index === 9) return 'rank-last';
    return 'rank-normal';
};

const normalizeMarketLabel = (value: string) =>
    value.toLowerCase().replace(/\s+index/g, '').replace(/\s+/g, ' ').trim();

const symbolFromActiveItem = (item: any): string => String(item?.underlying_symbol ?? item?.symbol ?? '');

const resolveSymbol = (market: Market, activeSymbols: any[]) => {
    const aliases = market.aliases.map(normalizeMarketLabel);
    const match = activeSymbols.find(item => {
        const labels = [item.underlying_symbol_name, item.display_name, item.market_display_name, item.submarket_display_name]
            .filter(Boolean)
            .map((value: string) => normalizeMarketLabel(String(value)));
        const symbol = symbolFromActiveItem(item);
        return labels.some((label: string) => aliases.includes(label)) || symbol === market.fallback;
    });
    return symbolFromActiveItem(match);
};

const getMarketPrecision = (item: any): number | undefined =>
    precisionFromPip(item?.pip_size ?? item?.pip);

const NexulaDigitIntelligence = () => {
    const [selectedMarket, setSelectedMarket] = useState(MARKETS[0].name);
    const [sampleWindow, setSampleWindow] = useState(1000);
    const [streamWindow, setStreamWindow] = useState(100);
    const [paused, setPaused] = useState(false);
    const [status, setStatus] = useState<'CONNECTING' | 'CONNECTED' | 'DISCONNECTED'>('CONNECTING');
    const [latency, setLatency] = useState<number | null>(null);
    const [tickCounter, setTickCounter] = useState(0);
    const [marketStates, setMarketStates] = useState<Record<string, MarketState>>({});
    const [isFullscreen, setIsFullscreen] = useState(false);
    const [feedError, setFeedError] = useState('');
    const socketRef = useRef<WebSocket | null>(null);
    const reconnectRef = useRef(0);
    const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const watchdogRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);
    const pingSentRef = useRef(0);
    const pausedRef = useRef(false);
    const marketStatesRef = useRef<Record<string, MarketState>>({});
    const mountedRef = useRef(true);
    const lastMessageAtRef = useRef(0);
    const selectedMarketRef = useRef(selectedMarket);

    useEffect(() => { pausedRef.current = paused; }, [paused]);
    useEffect(() => { selectedMarketRef.current = selectedMarket; }, [selectedMarket]);
    useEffect(() => { marketStatesRef.current = marketStates; }, [marketStates]);

    const selected = marketStates[selectedMarket];
    const selectedTicks = selected?.ticks || [];
    const visibleTicks = useMemo(() => selectedTicks.slice(-sampleWindow), [selectedTicks, sampleWindow]);
    const stats = useMemo(() => getStats(visibleTicks), [visibleTicks]);
    const recentTicks = useMemo(() => selectedTicks.slice(-streamWindow).slice().reverse(), [selectedTicks, streamWindow]);

    const updateMarket = useCallback((marketName: string, updater: (current: MarketState) => MarketState) => {
        setMarketStates(previous => {
            const current = previous[marketName] || { symbol: '', ticks: [], available: false };
            const next = updater(current);
            const updated = { ...previous, [marketName]: next };
            marketStatesRef.current = updated;
            return updated;
        });
    }, []);

    const connect = useCallback(() => {
        if (!mountedRef.current) return;
        if (socketRef.current && socketRef.current.readyState <= WebSocket.OPEN) return;
        setStatus('CONNECTING');
        setFeedError('');
        let socket: WebSocket;
        try {
            socket = new WebSocket(PUBLIC_WS);
        } catch {
            setStatus('DISCONNECTED');
            setFeedError('Browser could not create the public Deriv connection.');
            return;
        }
        socketRef.current = socket;

        socket.onopen = () => {
            setStatus('CONNECTED');
            lastMessageAtRef.current = Date.now();
            socket.send(JSON.stringify({ active_symbols: 'full', req_id: 1 }));
            if (heartbeatRef.current) clearInterval(heartbeatRef.current);
            heartbeatRef.current = setInterval(() => {
                if (socket.readyState === WebSocket.OPEN) {
                    pingSentRef.current = Date.now();
                    socket.send(JSON.stringify({ ping: 1 }));
                }
            }, 15000);
            if (watchdogRef.current) clearInterval(watchdogRef.current);
            watchdogRef.current = setInterval(() => {
                if (socket.readyState === WebSocket.OPEN && Date.now() - (lastMessageAtRef.current || Date.now()) > 35000) {
                    socket.close();
                }
            }, 5000);
        };

        socket.onmessage = event => {
            lastMessageAtRef.current = Date.now();
            let data: any;
            try { data = JSON.parse(event.data); } catch { return; }
            if (data.msg_type === 'ping' || data.ping) {
                if (pingSentRef.current) setLatency(Date.now() - pingSentRef.current);
                return;
            }
            if (data.error) {
                setFeedError(String(data.error.message || 'Deriv returned a market-data error.'));
                return;
            }
            if (data.msg_type === 'active_symbols') {
                const symbols = Array.isArray(data.active_symbols) ? data.active_symbols : [];
                if (!symbols.length) {
                    setFeedError('Deriv connected, but returned an empty active-symbol list. The instrument feed cannot be started.');
                    return;
                }
                const resolved = MARKETS.map(market => {
                    const symbol = resolveSymbol(market, symbols);
                    const metadata = symbols.find((item: any) => symbolFromActiveItem(item) === symbol);
                    return { market, symbol, precision: getMarketPrecision(metadata) };
                }).filter(item => item.symbol);
                resolved.forEach(({ market, symbol, precision }) => {
                    updateMarket(market.name, current => ({ ...current, symbol, precision, available: true }));
                    socket.send(JSON.stringify({
                        ticks_history: symbol, count: 1000, end: 'latest', style: 'ticks', req_id: 100 + MARKETS.findIndex(item => item.name === market.name),
                    }));
                    socket.send(JSON.stringify({ ticks: symbol, subscribe: 1, req_id: 500 + MARKETS.findIndex(item => item.name === market.name) }));
                });
                MARKETS.filter(market => !resolved.some(item => item.market.name === market.name)).forEach(market => {
                    updateMarket(market.name, current => ({ ...current, available: false }));
                });
                return;
            }
            const requestId = data.echo_req?.req_id ?? data.req_id;
            const marketIndex = typeof requestId === 'number'
                ? (requestId >= 500 ? requestId - 500 : requestId >= 100 ? requestId - 100 : -1)
                : -1;
            const requestMarket = marketIndex >= 0 && marketIndex < MARKETS.length ? MARKETS[marketIndex].name : '';
            const requestedSymbol = String(data.echo_req?.ticks_history ?? data.echo_req?.ticks ?? data.history?.symbol ?? '');
            const historyMarket = requestMarket || MARKETS.find(market => marketStatesRef.current[market.name]?.symbol === requestedSymbol)?.name || '';
            if (data.msg_type === 'history' && historyMarket && data.history?.prices && data.history?.times) {
                const historyTicks = data.history.prices.map((price: number, index: number) =>
                    makeTick(Number(price), Number(data.history.times[index]), data.pip_size ?? marketStatesRef.current[historyMarket]?.precision)
                );
                updateMarket(historyMarket, current => ({ ...current, ticks: historyTicks.slice(-2000) }));
                return;
            }
            if (data.msg_type === 'tick' && data.tick) {
                const symbol = String(data.tick.underlying_symbol || data.tick.symbol || data.echo_req?.ticks || '');
                const target = requestMarket || MARKETS.find(market => marketStatesRef.current[market.name]?.symbol === symbol)?.name;
                if (!target || pausedRef.current) return;
                const nextTick = makeTick(
                    Number(data.tick.quote),
                    Number(data.tick.epoch),
                    data.tick.pip_size ?? data.pip_size ?? marketStatesRef.current[target]?.precision
                );
                updateMarket(target, current => ({ ...current, ticks: [...current.ticks, nextTick].slice(-2000) }));
                if (target === selectedMarketRef.current) setTickCounter(count => count + 1);
            }
        };

        socket.onerror = () => {
            setFeedError('Deriv public market-data WebSocket error. Check the network or browser connection; automatic reconnection will continue.');
        };
        socket.onclose = () => {
            if (heartbeatRef.current) clearInterval(heartbeatRef.current);
            if (watchdogRef.current) clearInterval(watchdogRef.current);
            setStatus('DISCONNECTED');
            if (mountedRef.current) setFeedError(previous => previous || 'Deriv public feed disconnected. Reconnecting automatically.');
            if (!mountedRef.current) return;
            const delay = Math.min(30000, 1000 * Math.pow(2, reconnectRef.current));
            reconnectRef.current += 1;
            if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
            reconnectTimerRef.current = setTimeout(connect, delay);
        };
    }, [updateMarket]);

    useEffect(() => {
        mountedRef.current = true;
        connect();
        return () => {
            mountedRef.current = false;
            if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
            if (watchdogRef.current) clearInterval(watchdogRef.current);
            if (heartbeatRef.current) clearInterval(heartbeatRef.current);
            if (socketRef.current) {
                socketRef.current.onclose = null;
                socketRef.current.close();
            }
        };
    }, [connect]);

    const alerts = useMemo(() => {
        const found: Alert[] = [];
        MARKETS.forEach(market => {
            const state = marketStates[market.name];
            if (!state?.available || state.ticks.length < 1000) return;
            const sample = state.ticks.slice(-1000);
            const distribution = getStats(sample);
            const greenDigit = distribution.ranked[0].digit;
            const lowOver = [0, 1, 2].every(digit => distribution.percentages[digit] < 9.9);
            const over2 = distribution.over[2];
            if (lowOver && over2 > 71 && greenDigit >= 4 && greenDigit <= 9) {
                const entry = distribution.percentages[1] <= distribution.percentages[2] ? 1 : 2;
                found.push({ market: market.name, symbol: state.symbol, direction: 'OVER 2', confidence: over2, entry, greenDigit });
            }
            const lowUnder = [7, 8, 9].every(digit => distribution.percentages[digit] < 9.9);
            const under7 = distribution.under[7];
            if (lowUnder && under7 > 71 && greenDigit >= 0 && greenDigit <= 5) {
                const entry = distribution.percentages[7] <= distribution.percentages[8] ? 7 : 8;
                found.push({ market: market.name, symbol: state.symbol, direction: 'UNDER 7', confidence: under7, entry, greenDigit });
            }
        });
        return found.sort((a, b) => b.confidence - a.confidence);
    }, [marketStates]);

    const exportCsv = () => {
        const rows = ['timestamp,quote,digit', ...selectedTicks.slice(-1000).map(tick =>
            [new Date(tick.epoch * 1000).toISOString(), tick.displayQuote, tick.digit].join(',')
        )];
        const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = 'nexula-deriv-ticks-' + selectedMarket.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.csv';
        anchor.click();
        URL.revokeObjectURL(url);
    };

    const toggleFullscreen = async () => {
        try {
            if (!document.fullscreenElement) {
                await document.documentElement.requestFullscreen();
                setIsFullscreen(true);
            } else {
                await document.exitFullscreen();
                setIsFullscreen(false);
            }
        } catch { setFeedError('Fullscreen is not available in this browser window.'); }
    };

    const selectedMarketState = marketStates[selectedMarket];
    const currentDigit = selectedTicks.length ? selectedTicks[selectedTicks.length - 1].digit : -1;
    const statusClass = status.toLowerCase();

    return (
        <section className='nexula-digit-intel'>
            <header className='nexula-intel-header'>
                <div className='nexula-intel-brand'>
                    <span className='nexula-intel-kicker'>NEXULA / MARKET INTELLIGENCE</span>
                    <h1>DERIV DIGIT INTELLIGENCE PANEL</h1>
                    <span className='nexula-intel-subtitle'>PUBLIC MARKET DATA · ANALYSIS ONLY · NO ACCOUNT ACCESS</span>
                </div>
                <div className='nexula-intel-status'>
                    <span className={'nexula-status-dot ' + statusClass} />
                    <strong>{status}</strong>
                    <span>{latency === null ? '—' : latency + ' ms'}</span>
                    <span className='nexula-status-divider'>|</span>
                    <span>{tickCounter.toLocaleString()} LIVE TICKS</span>
                </div>
            </header>

            <div className='nexula-intel-toolbar'>
                <label>MARKET
                    <select value={selectedMarket} onChange={event => { setSelectedMarket(event.target.value); setTickCounter(0); }}>
                        {MARKETS.map(market => (
                            <option key={market.name} value={market.name}>
                                {market.name}{marketStates[market.name]?.available === false ? ' · UNAVAILABLE' : ''}
                            </option>
                        ))}
                    </select>
                </label>
                <label>SAMPLE WINDOW
                    <select value={sampleWindow} onChange={event => setSampleWindow(Number(event.target.value))}>
                        {[50, 100, 250, 500, 1000].map(value => <option key={value} value={value}>{value.toLocaleString()} TICKS</option>)}
                    </select>
                </label>
                <div className='nexula-intel-toolbar-actions'>
                    <button type='button' onClick={() => setPaused(value => !value)}>{paused ? 'RESUME FEED' : 'PAUSE FEED'}</button>
                    <button type='button' onClick={exportCsv} disabled={!selectedTicks.length}>EXPORT CSV</button>
                    <button type='button' onClick={toggleFullscreen}>{isFullscreen ? 'EXIT FULLSCREEN' : 'FULLSCREEN'}</button>
                </div>
            </div>

            {feedError && <div className='nexula-feed-error' role='status'>{feedError}</div>}
            {selectedMarketState?.available === false && status === 'CONNECTED' && (
                <div className='nexula-feed-error'>This instrument was not returned by Deriv active_symbols for the current public feed. It is not being simulated.</div>
            )}

            <div className='nexula-intel-grid'>
                <article className='nexula-panel nexula-distribution'>
                    <div className='nexula-panel-heading'>
                        <div><span>01 / FREQUENCY MAP</span><h2>DIGIT DISTRIBUTION</h2></div>
                        <strong>{stats.total.toLocaleString()} / {sampleWindow.toLocaleString()}</strong>
                    </div>
                    <div className='nexula-digit-grid'>
                        {stats.counts.map((count, digit) => (
                            <div key={digit} className={'nexula-digit-orb ' + rankFor(digit, stats.ranked) + (digit === currentDigit ? ' is-current' : '')}>
                                <b>{digit}</b>
                                <strong>{stats.percentages[digit].toFixed(2)}%</strong>
                                <span>{count.toLocaleString()} hits</span>
                                <small>RANK #{stats.ranked.findIndex(item => item.digit === digit) + 1 || '—'}</small>
                            </div>
                        ))}
                    </div>
                    <div className='nexula-legend'>
                        <span><i className='legend-green' /> MOST</span><span><i className='legend-blue' /> SECOND</span><span><i className='legend-orange' /> SECOND LOW</span><span><i className='legend-red' /> LOWEST</span>
                    </div>
                </article>

                <article className='nexula-panel nexula-frequency'>
                    <div className='nexula-panel-heading'><div><span>02 / LIVE DISTRIBUTION</span><h2>DIGIT FREQUENCY</h2></div><strong>{selectedMarketState?.symbol || 'RESOLVING SYMBOL'}</strong></div>
                    <div className='nexula-frequency-chart'>
                        {stats.percentages.map((percentage, digit) => (
                            <div className='nexula-frequency-column' key={digit}>
                                <span>{percentage.toFixed(1)}%</span>
                                <div className='nexula-frequency-track'><i style={{ height: Math.max(percentage, 1) + '%' }} className={rankFor(digit, stats.ranked)} /></div>
                                <b>{digit}</b>
                            </div>
                        ))}
                    </div>
                    <div className='nexula-contract-breakdown'>
                        <div className='nexula-breakdown-label'>OVER BAR <small>QUOTE DIGIT &gt; TARGET</small></div>
                        <div className='nexula-contract-values'>
                            {stats.over.map((value, index) => <span key={index} className={index === 2 && value > 71 ? 'is-trigger' : ''}><b>O&gt;{index}</b>{value.toFixed(1)}%</span>)}
                        </div>
                        <div className='nexula-breakdown-label'>UNDER BAR <small>QUOTE DIGIT &lt; TARGET</small></div>
                        <div className='nexula-contract-values'>
                            {stats.under.map((value, index) => <span key={index} className={index === 7 && value > 71 ? 'is-trigger' : ''}><b>U&lt;{index}</b>{value.toFixed(1)}%</span>)}
                        </div>
                    </div>
                </article>

                <article className='nexula-panel nexula-stream'>
                    <div className='nexula-panel-heading'>
                        <div><span>03 / TICK-BY-TICK TAPE</span><h2>RECENT DIGITS STREAM</h2></div>
                        <div className='nexula-stream-options'>{[30, 100, 250, 500, 1000].map(value => <button type='button' key={value} className={streamWindow === value ? 'is-active' : ''} onClick={() => setStreamWindow(value)}>{value}</button>)}</div>
                    </div>
                    <div className='nexula-digit-tape'>
                        {recentTicks.map((tick, index) => <span key={tick.epoch + '-' + index} className={rankFor(tick.digit, stats.ranked)} title={new Date(tick.epoch * 1000).toLocaleTimeString()}>{tick.digit}</span>)}
                        {!recentTicks.length && <p>Waiting for public tick history and live updates…</p>}
                    </div>
                    <div className='nexula-stream-footer'><span>NEWEST FIRST</span><span>{selectedTicks.length.toLocaleString()} BUFFERED / 2,000 MAX</span></div>
                </article>

                <article className='nexula-panel nexula-scanner'>
                    <div className='nexula-panel-heading'><div><span>04 / MULTI-MARKET RADAR</span><h2>STRATEGY ALERTS &amp; SCANNER</h2></div><strong>{alerts.length} QUALIFIERS</strong></div>
                    <div className='nexula-scanner-rules'>
                        <span><i className='legend-gold' /> OVER 2: digits 0–2 below 9.9% · O&gt;2 above 71%</span>
                        <span><i className='legend-pink' /> UNDER 7: digits 7–9 below 9.9% · U&lt;7 above 71%</span>
                    </div>
                    <div className='nexula-alert-list'>
                        {alerts.map((alert, index) => (
                            <div className={'nexula-alert-card ' + (alert.direction === 'OVER 2' ? 'alert-over' : 'alert-under')} key={alert.symbol + alert.direction}>
                                <div className='nexula-alert-rank'>#{index + 1}</div>
                                <div className='nexula-alert-main'>
                                    <strong>{alert.market}</strong>
                                    <span>{alert.symbol} · GREEN DIGIT {alert.greenDigit}</span>
                                </div>
                                <div className='nexula-alert-direction'>{alert.direction}</div>
                                <div className='nexula-alert-confidence'><b>{alert.confidence.toFixed(2)}%</b><span>CONFIDENCE</span></div>
                                <div className='nexula-alert-entry'><b>{alert.entry}</b><span>ENTRY DIGIT</span></div>
                            </div>
                        ))}
                        {!alerts.length && <div className='nexula-empty-alerts'><strong>SCANNING 19 MARKETS</strong><span>Qualifiers appear after a market has 1,000 live/history ticks and satisfies every rule. No qualifying setup currently detected.</span></div>}
                    </div>
                    <div className='nexula-market-coverage' aria-label='All-market scanner coverage'>
                        {MARKETS.map(market => {
                            const state = marketStates[market.name];
                            const count = state?.ticks.length || 0;
                            const phase = state?.available === false ? 'UNAVAILABLE' : !state?.available ? 'DISCOVERING' : count >= 1000 ? 'READY' : 'COLLECTING';
                            const progress = state?.available ? Math.min(100, (count / 1000) * 100) : 0;
                            return (
                                <div className={'nexula-market-coverage-row coverage-' + phase.toLowerCase()} key={market.name}>
                                    <div className='nexula-market-coverage-top'>
                                        <strong>{market.name}</strong>
                                        <span>{phase}</span>
                                    </div>
                                    <div className='nexula-market-progress'><i style={{ width: progress + '%' }} /></div>
                                    <small>{state?.symbol || 'Awaiting Deriv symbol'} · {count.toLocaleString()} / 1,000 ticks</small>
                                </div>
                            );
                        })}
                    </div>
                    <div className='nexula-scanner-footer'>
                        <span>{MARKETS.filter(market => marketStates[market.name]?.available).length} / 19 MARKETS CONNECTED</span>
                        <span>1,000-TICK SCANNER WINDOW</span>
                    </div>
                </article>
            </div>
            <footer className='nexula-intel-footer'><span>NEXULA DERIV DIGIT INTELLIGENCE</span><span>PUBLIC DATA ONLY · SIGNALS ARE STATISTICAL CONDITIONS, NOT TRADE INSTRUCTIONS</span></footer>
        </section>
    );
};

export default NexulaDigitIntelligence;
