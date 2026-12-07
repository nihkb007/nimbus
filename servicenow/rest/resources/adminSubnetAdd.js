// Nimbus REST resource: POST /v1/admin/subnets/add (adds suggested subnets to a site, or creates the site). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSubnetAdd', request, response);
})(request, response);
