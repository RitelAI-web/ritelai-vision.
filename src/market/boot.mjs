import { analyzeMarket, detectZones, marketFreshness, isSymbolEnabled, classifyMarketRegime, adaptiveVolatility, detectNoTrade } from './technical-engine.mjs?v=20270102-41';
/** Public bridge for the existing MT5/market adapters. No network or synthetic candles. */
const api = Object.freeze({ analyzeMarket, detectZones, marketFreshness, isSymbolEnabled, classifyMarketRegime, adaptiveVolatility, detectNoTrade, version:'1.1.0' });
Object.defineProperty(window,'RitelAIMarketEngine',{value:api,configurable:false,writable:false});
window.dispatchEvent(new CustomEvent('ritelai:market-engine-ready',{detail:{version:api.version}}));
window.addEventListener('ritelai:market-candles',event=>{
  const payload=event.detail;
  if(!payload||!Array.isArray(payload.candles))return;
  try{
    const result=api.analyzeMarket(payload);
    window.dispatchEvent(new CustomEvent('ritelai:market-analysis',{detail:result}));
  }catch(error){
    window.dispatchEvent(new CustomEvent('ritelai:market-analysis-error',{detail:{message:error.message}}));
  }
});
