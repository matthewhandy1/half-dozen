import { createContext, useContext } from 'react';
import { getChartForGen } from '../constants';

// Which ROM hack's type matchups the team builder uses (null = the official chart for the
// generation). Set when a hack run's party is loaded into the team builder.
export const TypeRulesContext = createContext<string | null>(null);

export const useTypeChart = (generation: number) => getChartForGen(generation, useContext(TypeRulesContext));
export const useTypeRules = () => useContext(TypeRulesContext);
