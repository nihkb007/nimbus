// Nimbus REST resource: POST /v1/admin/subnets/restore (takes a subnet off the dismissed list). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSubnetRestore', request, response);
})(request, response);
