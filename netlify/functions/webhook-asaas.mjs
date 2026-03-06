import { getSupabase, headers } from './shared.mjs';

export async function handler(event) {
    if (event.httpMethod !== 'POST') {
        return { statusCode: 200, headers, body: JSON.stringify({ received: true }) };
    }

    try {
        const { event: asaasEvent, payment } = JSON.parse(event.body);

        if (!payment || !payment.id) {
            return { statusCode: 200, headers, body: JSON.stringify({ received: true }) };
        }

        if (payment.externalReference !== 'copos') {
            return { statusCode: 200, headers, body: JSON.stringify({ received: true }) };
        }

        let newStatus = null;
        switch (asaasEvent) {
            case 'PAYMENT_CONFIRMED':
            case 'PAYMENT_RECEIVED':
                newStatus = 'RECEIVED';
                break;
            case 'PAYMENT_RECEIVED_IN_CASH_UNDONE':
                newStatus = 'PENDING';
                break;
            case 'PAYMENT_OVERDUE':
                newStatus = 'OVERDUE';
                break;
            case 'PAYMENT_DELETED':
                newStatus = 'DELETED';
                break;
            case 'PAYMENT_REFUNDED':
                newStatus = 'REFUNDED';
                break;
            case 'PAYMENT_CREATED':
                newStatus = 'PENDING';
                break;
            case 'PAYMENT_UPDATED':
                newStatus = payment.status;
                break;
            default:
                if (payment.status === 'RECEIVED_IN_CASH') {
                    newStatus = 'RECEIVED_IN_CASH';
                } else {
                    return { statusCode: 200, headers, body: JSON.stringify({ received: true }) };
                }
        }

        const supabase = getSupabase();
        await supabase
            .from('vendas_copos')
            .update({ status: newStatus })
            .eq('payment_id', payment.id);

        return { statusCode: 200, headers, body: JSON.stringify({ received: true }) };
    } catch (err) {
        return { statusCode: 200, headers, body: JSON.stringify({ received: true }) };
    }
}
