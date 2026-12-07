// Nimbus REST resource: POST /v1/admin/subnets/dismiss (hides a suggested subnet, or snoozes it for 30 days). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSubnetDismiss', request, response);
})(request, response);
