/**
 * What the pages of a store use of WordPress and of common themes and plugins. Everything else is only for staff, because
 * many plugins forget to check who asks. A store adds its own names in the settings visitorActions and visitorApis.
 *
 * An action is the name of a background request, which goes to admin-ajax.php or admin-post.php.
 */

/** Actions that send a form. All of them share one limit, see the rule form-rate. */
export const FORM_ACTIONS = [
  // Avada. Its action for forms that go to any address is a hole: CVE-2022-1386
  'fusion_form_submit_ajax',
  'fusion_form_submit_form_to_database',
  'fusion_form_submit_form_to_database_email',
  'fusion_form_submit_form_to_email',

  'elementor_pro_forms_send_form', // Elementor
  'et_pb_submit_subscribe_form', // Divi
  'fluentform_submit', // Fluent Forms
  'forminator_submit*', // Forminator
  'frm_entries_create', // Formidable Forms
  'nf_ajax_submit', // Ninja Forms
  'seed_comfirm_submit', // Seed Confirm
  'seed_confirm_form_submit',
  'sgpb_subscription_submission', // Popup Builder
  'wpforms_submit', // WPForms
];

/** Actions that show something on a page */
const PAGE_ACTIONS = [
  'heartbeat', // WordPress: a login that has ended
  'generate-password', // WordPress: the page for a new password

  'avada_set_ajax_post_views', // Avada
  'awb_instagram_get_data',
  'awb_stripe_button_submit',
  'fusion_cache_map',
  'fusion_form_update_view',
  'fusion_login_nonce',
  'fusion_quick_view_load',
  'live_search_retrieve_posts',

  'awdr_get_product_discount', // Discount Rules
  'c4wp_ajax_verify', // CAPTCHA 4WP
  'get_antibot_keys', // All-In-One Security
  'get_shortcode_ajax', // Seed Confirm
  'nf_ajax_get_new_nonce', // Ninja Forms
  'paymentajax', // 2C2P
  'pys_api_event', // PixelYourSite
  'pys_get_gdpr_filters_values',
  'revslider_ajax_call_front', // Slider Revolution
  'sbi_do_locator', // Smash Balloon Instagram Feed
  'sbi_get_comment_cache',
  'sbi_load_more_clicked',
  'sbi_on_ajax_test_trigger',
  'sbi_remote_comments_needed',
  'sbi_resized_images_submit',
  'sbi_update_comment_cache',
  'simbatfa-init-otp', // All-In-One Security
  'wc_product_addons_calculate_tax', // WooCommerce Product Add-Ons
  'wdr_ajax', // Discount Rules
  'woocommerce_ajax_add_to_cart', // a common addition to a theme
  'yith_wocc_add_address_ajax', // YITH One-Click Checkout
  'yith_wocc_load',
];

export const VISITOR_ACTIONS = [...FORM_ACTIONS, ...PAGE_ACTIONS];

/** Parts of the REST API, by the address behind /wp-json/ */
export const VISITOR_APIS = ['contact-form-7/*'];
