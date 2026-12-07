// Nimbus REST resource: GET /v1/admin/subnets/suggestions (Suggested Subnets: office networks devices reported that are in no site yet). Signed-in Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminSubnetSuggestions', request, response);
})(request, response);
