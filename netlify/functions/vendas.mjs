import { getSupabase, headers } from './shared.mjs';

export async function handler(event) {
    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers };
    }

    if (event.httpMethod !== 'GET') {
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    try {
        const supabase = getSupabase();
        const vendedor = event.queryStringParameters?.vendedor;

        let query = supabase
            .from('vendas_copos')
            .select('*')
            .order('created_at', { ascending: false });

        if (vendedor && vendedor !== 'todos') {
            query = query.eq('vendedor', vendedor);
        }

        const { data, error } = await query;

        if (error) throw error;
        return { statusCode: 200, headers, body: JSON.stringify(data || []) };
    } catch (err) {
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'Erro ao buscar vendas.' }) };
    }
}
