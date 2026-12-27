/** Limits per minute */
import { describe, expect, it, vi } from 'vitest';
import { ACTION, AJAX, CUSTOMER, FEEDBACK, expectPass, expectStop, log, newIp, send } from './support/store.js';

const CHECKOUT = '/?wc-ajax=checkout';
const ORDER = { form: { 'woocommerce-process-checkout-nonce': 'abc' }, headers: CUSTOMER };
const repeat = async (times, run) => {
  for (let i = 0; i < times; i++) await run(i);
};

describe('orders', () => {
  it('stops the 9th order from one IP, and only from that IP', async () => {
    const ip = newIp();
    await repeat(8, () => expectPass(CHECKOUT, { ...ORDER, ip }));
    await expectStop('order-rate', CHECKOUT, { ...ORDER, ip });
    await expectPass(CHECKOUT, { ...ORDER, ip: newIp() });
  });

  it('starts again in the next minute', async () => {
    const ip = newIp();
    await repeat(9, () => send(CHECKOUT, { ...ORDER, ip }));
    expect(log.warnings).toHaveLength(1);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    await expectPass(CHECKOUT, { ...ORDER, ip });
  });

  it('counts visitors with IPv6 by network', async () => {
    await repeat(8, (i) => expectPass(CHECKOUT, { ...ORDER, ip: '2001:db8:1:2::' + i }));
    await expectStop('order-rate', CHECKOUT, { ...ORDER, ip: '2001:db8:1:2::ffff' });
  });

  it('cannot count without an IP, so the order passes', async () => {
    await repeat(10, () => expectPass(CHECKOUT, { ...ORDER, ip: '' }));
  });
});

describe('forms', () => {
  it.each([
    ['Avada form', AJAX, { form: { action: 'fusion_form_submit_form_to_database', formData: 'a=1' } }],
    ['coupon', '/?wc-ajax=apply_coupon', { form: { coupon_code: 'A' } }],
    ['contact form', FEEDBACK, { files: [['a', '1']] }],
    ['upload', '/', { files: [['f', 'x', 'a.jpg']] }],
  ])('stops the 21st: %s', async (_, path, options) => {
    const form = { ...options, headers: CUSTOMER, ip: newIp() };
    await repeat(20, () => expectPass(path, form));
    const { status, headers } = await expectStop('form-rate', path, form);
    expect(status).toBe(429);
    expect(headers.get('retry-after')).toBe('60');
  });

  it('counts the forms of every known plugin', async () => {
    const actions = [
      'elementor_pro_forms_send_form',
      'et_pb_submit_subscribe_form',
      'fluentform_submit',
      'forminator_submit_form_custom-forms',
      'frm_entries_create',
      'nf_ajax_submit',
      'seed_comfirm_submit',
      'seed_confirm_form_submit',
      'sgpb_subscription_submission',
      'wpforms_submit',
    ];
    const ip = newIp();
    const form = (i) => ({ form: { action: actions[i % actions.length] }, headers: CUSTOMER, ip });
    await repeat(20, (i) => expectPass(AJAX, form(i)));
    await expectStop('form-rate', AJAX, form(20));
  });

  it('does not count other background requests', async () => {
    const visitor = { headers: CUSTOMER, ip: newIp() };
    await repeat(25, () => expectPass(AJAX, { form: { action: ACTION, x: '1' }, ...visitor }));
    await repeat(25, () => expectPass('/?wc-ajax=get_refreshed_fragments', { form: { time: '1' }, ...visitor }));
  });
});
