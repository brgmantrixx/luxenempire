import React, { useEffect, useState } from 'react';
import { api_base } from '@/external/bot-skeleton';
import { useApiBase } from '@/hooks/useApiBase';
import { CONNECTION_STATUS } from '@/external/bot-skeleton/services/api/observables/connection-status-stream';

type LiveMarket = { symbol: string; name: string };
type LiveTick = { quote: number; epoch: number; digit: number };

const LiveDerivFeed = () => {
    const { connectionStatus } = useApiBase();
    const [markets, setMarkets] = useState<LiveMarket[]>([]);
    const [symbol, setSymbol] = useState('1HZ100V');
    const [tick, setTick] = useState<LiveTick | null>(null);
    const [feedState, setFeedState] = useState('WAITING FOR DERIV');
    const [feedError, setFeedError] = useState('');

    useEffect(() => {
        const api = api_base.api;
        if (connectionStatus !== CONNECTION_STATUS.OPENED || !api || api.connection?.readyState !== 1) {
            setFeedState('DISCONNECTED');
            setTick(null);
            setMarkets([]);
            return;
        }
        let active = true;
        setFeedState('LOADING MARKETS');
        setFeedError('');
        api.send({ active_symbols: 'brief' }).then((response: any) => {
            if (!active) return;
            if (response?.error) throw new Error(response.error.message || 'Active markets request failed');
            const nextMarkets: LiveMarket[] = (response?.active_symbols || [])
                .filter((item: any) => /volatility|jump/i.test(String(item.display_name || item.submarket || item.market || '')) ||
                    /^(R_\d+|1HZ\d+V|JD\d+)$/.test(String(item.symbol || '')))
                .map((item: any) => ({ symbol: String(item.symbol), name: String(item.display_name || item.symbol) }))
                .filter((item: LiveMarket) => item.symbol);
            const unique = Array.from(new Map(nextMarkets.map(item => [item.symbol, item] as [string, LiveMarket])).values());
            setMarkets(unique);
            setSymbol(current => unique.some(item => item.symbol === current) ? current : unique[0]?.symbol || '');
            setFeedState(unique.length ? 'MARKETS READY' : 'NO MARKETS RETURNED');
        }).catch((error: any) => {
            if (active) {
                setFeedState('FEED ERROR');
                setFeedError(error?.message || 'Unable to load Deriv markets');
            }
        });
        return () => { active = false; };
    }, [connectionStatus]);

    useEffect(() => {
        const api = api_base.api;
        if (connectionStatus !== CONNECTION_STATUS.OPENED || !api || api.connection?.readyState !== 1 || !symbol) {
            setTick(null);
            if (connectionStatus !== CONNECTION_STATUS.OPENED) setFeedState('DISCONNECTED');
            return;
        }
        let active = true;
        let subscriptionId: string | undefined;
        setTick(null);
        setFeedState('SUBSCRIBING');
        setFeedError('');
        const subscription = api.onMessage().subscribe(({ data }: any) => {
            if (!active || data?.msg_type !== 'tick' || data?.tick?.symbol !== symbol) return;
            const quote = Number(data.tick.quote);
            const epoch = Number(data.tick.epoch);
            const pipSize = Number(data.tick.pip_size ?? 2);
            if (!Number.isFinite(quote) || !Number.isFinite(epoch)) return;
            const digit = Number(quote.toFixed(Math.max(0, Math.min(8, pipSize))).replace('.', '').replace('-', '').slice(-1));
            setTick({ quote, epoch, digit });
            setFeedState('CONNECTED');
        });
        api.send({ ticks_history: symbol, count: 1, end: 'latest', style: 'ticks', subscribe: 1 }).then((response: any) => {
            if (!active) {
                if (response?.subscription?.id) api.send({ forget: response.subscription.id }).catch(() => undefined);
                return;
            }
            if (response?.error) throw new Error(response.error.message || 'Tick subscription failed');
            subscriptionId = response?.subscription?.id;
            const price = Number(response?.history?.prices?.slice(-1)[0]);
            const epoch = Number(response?.history?.times?.slice(-1)[0]);
            if (Number.isFinite(price) && Number.isFinite(epoch)) {
                const pipSize = Number(response?.pip_size ?? 2);
                const digit = Number(price.toFixed(Math.max(0, Math.min(8, pipSize))).replace('.', '').replace('-', '').slice(-1));
                setTick({ quote: price, epoch, digit });
            }
            setFeedState('CONNECTED');
        }).catch((error: any) => {
            if (active) {
                setFeedState('FEED ERROR');
                setFeedError(error?.message || 'Unable to subscribe to live ticks');
            }
        });
        return () => {
            active = false;
            subscription?.unsubscribe?.();
            if (subscriptionId) api.send({ forget: subscriptionId }).catch(() => undefined);
        };
    }, [connectionStatus, symbol]);

    const connected = feedState === 'CONNECTED';
    return (
        <section className={'luxen-live-feed' + (connected ? ' is-connected' : '')} aria-label='Shared live Deriv market feed'>
            <div className='luxen-live-feed-status'><i /> <strong>{connected ? 'CONNECTED' : feedState}</strong><span>DERIV LIVE FEED</span></div>
            <label className='luxen-live-feed-market'>
                <span>MARKET</span>
                <select value={symbol} onChange={event => setSymbol(event.target.value)} disabled={!markets.length}>
                    {markets.map(market => <option value={market.symbol} key={market.symbol}>{market.name}</option>)}
                </select>
            </label>
            <div className='luxen-live-feed-quote'>
                <span>LAST QUOTE</span>
                <strong>{tick ? tick.quote.toFixed(2) : '—'}</strong>
            </div>
            <div className='luxen-live-feed-digit'>
                <span>LAST DIGIT</span>
                <strong>{tick ? tick.digit : '—'}</strong>
            </div>
            <div className='luxen-live-feed-time'>
                <span>LAST TICK</span>
                <strong>{tick ? new Date(tick.epoch * 1000).toLocaleTimeString([], { hour12: false }) : '—'}</strong>
            </div>
            {feedError && <span className='luxen-live-feed-error' title={feedError}>{feedError}</span>}
        </section>
    );
};

export default LiveDerivFeed;
