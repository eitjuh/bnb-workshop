// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {externalEuint64} from "encrypted-types/EncryptedTypes.sol";
import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {HackUSD} from "../src/HackUSD.sol";
import {ConfidentialHackUSD} from "../src/ConfidentialHackUSD.sol";
import {ConfidentialPayroll} from "../src/ConfidentialPayroll.sol";

contract ConfidentialPayrollTest is TestFhevm {
    HackUSD internal hUSD;
    ConfidentialHackUSD internal cHUSD;
    ConfidentialPayroll internal payroll;
    address internal employer = makeAddr("employer");
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");

    function setUp() public override {
        super.setUp();
        hUSD = new HackUSD();
        cHUSD = new ConfidentialHackUSD(hUSD);
        vm.prank(employer);
        payroll = new ConfidentialPayroll(cHUSD);
        _fund(1_000e6);
    }

    function test_payAllPaysEachSalary() public {
        _setSalary(alice, 300e6);
        _setSalary(bob, 500e6);
        vm.prank(employer);
        payroll.payAll();

        assertEq(decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice"), 300e6);
        assertEq(decrypt(cHUSD.confidentialBalanceOf(bob), address(cHUSD), "bob"), 500e6);    }

    function test_employerAndEmployeeCanReadSalary() public {
        _setSalary(alice, 300e6);
        assertEq(decrypt(payroll.salaryOf(alice), address(payroll), "alice"), 300e6);
        assertEq(decrypt(payroll.salaryOf(alice), address(payroll), "employer"), 300e6);
    }

    function test_otherEmployeeCannotReadSalary() public {
        _setSalary(alice, 300e6);
        vm.expectRevert();
        this.decryptSalaryAs(alice, "bob");
    }

    function test_updateSalaryKeepsOneEntry() public {
        _setSalary(alice, 300e6);
        _setSalary(alice, 400e6);
        assertEq(payroll.employeeCount(), 1);
        assertEq(decrypt(payroll.salaryOf(alice), address(payroll), "alice"), 400e6);
    }

    function test_underfundedPaymentMovesZero() public {
        _setSalary(alice, 2_000e6);
        vm.prank(employer);
        payroll.payAll();
        assertEq(decrypt(cHUSD.confidentialBalanceOf(alice), address(cHUSD), "alice"), 0);
    }

    function test_onlyOwner() public {
        (externalEuint64 s, bytes memory proof) = encryptUint64(1, address(payroll), alice);
        vm.startPrank(alice);
        vm.expectRevert(ConfidentialPayroll.NotOwner.selector);
        payroll.setSalary(alice, s, proof);
        vm.expectRevert(ConfidentialPayroll.NotOwner.selector);
        payroll.payAll();
        vm.stopPrank();
    }

    function decryptSalaryAs(address employee, string memory user) external returns (uint64) {
        return decrypt(payroll.salaryOf(employee), address(payroll), user);
    }

    function _setSalary(address employee, uint64 amount) internal {
        (externalEuint64 s, bytes memory proof) = encryptUint64(amount, address(payroll), employer);
        vm.prank(employer);
        payroll.setSalary(employee, s, proof);
    }

    function _fund(uint256 amount) internal {
        hUSD.mint(address(this), amount);
        hUSD.approve(address(cHUSD), amount);
        cHUSD.wrap(address(payroll), amount);
    }
}
