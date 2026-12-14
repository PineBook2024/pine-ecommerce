<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

class RoleSeeder extends Seeder
{
    public function run(): void
    {
        app(PermissionRegistrar::class)->forgetCachedPermissions();
        $permissions = ['cms.publish', 'marketing.manage', 'marketing.publish', 'reports.read', 'security.read', 'finance.approve', 'payouts.execute', 'fulfillment.manage', 'orders.read', 'payments.read', 'payments.manage', 'refunds.manage', 'operations.read', 'pricing.review', 'pricing.manage', 'catalog.review', 'sellers.review', 'finance.manage', 'cms.manage', 'support.manage', 'access.manage'];
        foreach ($permissions as $p) {
            Permission::findOrCreate($p, 'web');
        }
        foreach (['customer', 'seller', 'moderator', 'finance_admin', 'super_admin', 'seller_owner', 'seller_member', 'publisher_manager', 'catalog_moderator'] as $r) {
            Role::findOrCreate($r, 'web');
        }
        foreach (['content_editor' => ['operations.read', 'cms.manage'], 'content_publisher' => ['operations.read', 'cms.manage', 'cms.publish'], 'marketing_manager' => ['operations.read', 'marketing.manage', 'marketing.publish'], 'analyst' => ['operations.read', 'reports.read'], 'security_admin' => ['operations.read', 'security.read']] as $role => $scopes) {
            Role::findOrCreate($role, 'web')->syncPermissions($scopes);
        }
        Role::findByName('super_admin')->syncPermissions($permissions);
        Role::findByName('moderator')->syncPermissions(['operations.read', 'catalog.review', 'pricing.review', 'sellers.review', 'cms.manage', 'cms.publish', 'support.manage', 'orders.read']);
        Role::findByName('catalog_moderator')->syncPermissions(['operations.read', 'sellers.review', 'catalog.review', 'pricing.review']);
        Role::findByName('finance_admin')->syncPermissions(['reports.read', 'operations.read', 'finance.manage', 'finance.approve', 'payouts.execute', 'orders.read', 'payments.read', 'payments.manage', 'refunds.manage']);
    }
}
