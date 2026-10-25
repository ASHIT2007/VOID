import { parse } from 'mathjs';
import { registerTool, ToolHandler, ToolResult } from '../tool-registry.js';

export function registerCalculatorTools(): void {
  const handler: ToolHandler = async (args) => {
    const { expression } = args;
    if (typeof expression !== 'string' || !expression.trim() || expression.length > 1000) {
      return { content: '', error: 'Provide a scalar math expression of up to 1,000 characters' };
    }
    try {
      const functions = new Set(['abs', 'ceil', 'floor', 'round', 'sqrt', 'cbrt', 'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'log', 'log10', 'log2', 'exp', 'min', 'max', 'mean', 'median', 'sum', 'prod', 'pow', 'mod', 'sign']);
      const operators = new Set(['add', 'subtract', 'multiply', 'divide', 'pow', 'mod', 'unaryMinus', 'unaryPlus', 'factorial', 'percentage']);
      const constants = new Set(['pi', 'e', 'tau', 'phi']);
      const tree = parse(expression);
      let nodes = 0;
      tree.traverse(node => {
        if (++nodes > 128) throw new Error('Expression is too complex');
        if (!['ConstantNode', 'OperatorNode', 'ParenthesisNode', 'FunctionNode', 'SymbolNode'].includes(node.type)) throw new Error('Only scalar arithmetic and supported math functions are allowed');
        if (node.type === 'ConstantNode' && (typeof (node as any).value !== 'number' || !Number.isFinite((node as any).value))) throw new Error('Only finite numeric values are allowed');
        if (node.type === 'OperatorNode' && !operators.has((node as any).fn)) throw new Error('Unsupported operator');
        if (node.type === 'SymbolNode' && !constants.has((node as any).name) && !functions.has((node as any).name)) throw new Error('Unsupported symbol');
        if (node.type === 'FunctionNode' && ((node as any).fn.type !== 'SymbolNode' || !functions.has((node as any).fn.name) || (node as any).args.length > 32)) throw new Error('Unsupported function');
      });
      const result = tree.compile().evaluate();
      if (typeof result !== 'number' || !Number.isFinite(result)) throw new Error('Calculation must produce one finite number');
      return { content: `Result: ${result}` };
    } catch (error: any) {
      return { content: '', error: `Failed to evaluate expression: ${error.message}` };
    }
  };

  registerTool(
    'calculator',
    {
      type: 'function',
      function: {
        name: 'calculator',
        description: 'Evaluate finite scalar arithmetic and common math functions (sqrt, sin, log, min, max, mean). For arrays, units or programs use browser code execution.',
        parameters: {
          type: 'object',
          properties: {
            expression: { type: 'string', description: 'The math expression to evaluate' }
          },
          required: ['expression']
        }
      }
    },
    handler,
    { requiresConfirmation: false, readOnly: true, category: 'code' }
  );
}
