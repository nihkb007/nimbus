// Nimbus REST resource: POST /v1/admin/import (settings from a file). Nimbus Admin, checked in IntuneImagingAdmin.
(function process(/*RESTAPIRequest*/ request, /*RESTAPIResponse*/ response) {
    new IntuneImagingRest().run('adminImport', request, response);
})(request, response);
