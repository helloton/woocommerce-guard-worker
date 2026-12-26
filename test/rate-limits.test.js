/** Limits per minute */
import { describe, expect, it, vi } from 'vitest';
import { AJAX, CUSTOMER, expectPass, expectStop, log, send } from './support/store.js';

const CHECKOUT = '/?wc-ajax=checkout';
const ORDER = { form: { 'woocommerce-process-checkout-nonce': 'abc' }, headers: CUSTOMER };
const repeat = async (times, run) => {
  for (let i = 0; i < times; i++) await run(i);
};

describe('orders', () => {
  it('stops the 9th order from one IP, and only from that IP', async () => {
    await repeat(8, () => expectPass(CHECKOUT, { ...ORDER, ip: '203.0.113.1' }));
    await expectStop('order-rate', CHECKOUT, { ...ORDER, ip: '203.0.113.1' });
    await expectPass(CHECKOUT, { ...ORDER, ip: '203.0.113.2' });
  });

  it('starts again in the next minute', async () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now);
    await repeat(9, () => send(CHECKOUT, { ...ORDER, ip: '203.0.113.3' }));
    expect(log.warnings).toHaveLength(1);
    Date.now.mockReturnValue(now + 60_000);
    await expectPass(CHECKOUT, { ...ORDER, ip: '203.0.113.3' });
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
    ['Avada form', '198.51.100.1', AJAX, { form: { action: 'fusion_form_submit_form_to_database', formData: 'a=1' } }],
    ['coupon', '198.51.100.2', '/?wc-ajax=apply_coupon', { form: { coupon_code: 'A' } }],
    ['contact form', '198.51.100.3', '/wp-json/contact-form-7/v1/contact-forms/5/feedback', { files: [['a', '1']] }],
    ['upload', '198.51.100.4', '/', { files: [['f', 'x', 'a.jpg']] }],
  ])('stops the 21st: %s', async (_, ip, path, options) => {
    await repeat(20, () => expectPass(path, { ...options, headers: CUSTOMER, ip }));
    const { status, headers } = await expectStop('form-rate', path, { ...options, headers: CUSTOMER, ip });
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
      'seed_confirm',
      'sgpb_subscription_submission',
      'wpcf7-submit',
      'wpforms_submit',
    ];
    const form = (i) => ({ form: { action: actions[i % actions.length] }, headers: CUSTOMER, ip: '198.51.100.6' });
    await repeat(20, (i) => expectPass(AJAX, form(i)));
    await expectStop('form-rate', AJAX, form(20));
  });

  it('does not count other background requests', async () => {
    const form = { action: 'sbi_resized_images_submit', x: '1' };
    await repeat(25, () => expectPass(AJAX, { form, headers: CUSTOMER, ip: '198.51.100.5' }));
  });
});
